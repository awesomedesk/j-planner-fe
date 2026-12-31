import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { Settings, SettingsUpdateRequest } from '@/types/api';

import { settingsApi, toErrorMessage } from '@utils/api';
import { allowWrite } from '@utils/api/demo/demoBackend';

import { showNotice } from './noticeSlice';

/**
 * 설정 (08 §9 `/settings`, D-024·029). 사이드바 순서·표시·열림(US-19~21)과 달력 설정(US-26)이 같이 쓴다.
 * 바꾸면 화면에 먼저 반영하고 바뀐 항목만 PATCH, 실패하면 그 항목만 마지막에 저장된 값으로 되돌린다 (SET-05).
 */

/** 서버 기본값과 같다 (08 §9 표) */
export const DEFAULT_SETTINGS: Settings = {
  weekStartDay: 'SUN',
  startView: 'MONTH',
  timeFormat: '24H',
  slotMinutes: 60,
  showWeekNumbers: true,
  darkMode: false,
  colorTheme: 'GREEN',
  sidebarOpen: true,
  sidebarItems: [
    { type: 'TODO', visible: true },
    { type: 'DDAY', visible: true },
    { type: 'DIARY', visible: true },
    { type: 'MEMO', visible: true },
  ],
};

export const SETTINGS_SAVE_FAILED = '설정을 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.';

interface SettingsState {
  value: Settings;
  status: 'idle' | 'loading' | 'loaded' | 'failed';
}

const initialState: SettingsState = { value: DEFAULT_SETTINGS, status: 'idle' };

type SettingsKey = keyof Settings;
const keysOf = (patch: SettingsUpdateRequest) => Object.keys(patch) as SettingsKey[];

export const fetchSettings = createAsyncThunk<Settings, void, { rejectValue: string }>(
  'settings/fetch',
  async (_, { dispatch, rejectWithValue }) => {
    try {
      return await settingsApi.get();
    } catch (error) {
      const message = toErrorMessage(error);
      dispatch(showNotice(message, 'error'));
      return rejectWithValue(message);
    }
  }
);

/** superseded = 답을 받기 전에 같은 항목을 또 바꿈. 화면과 안내는 뒤 요청이 맡는다 (#463) */
export type SaveResult = 'saved' | 'failed' | 'blocked' | 'superseded';

type ThunkApi = { state: { settings: SettingsState } };
type GetState = () => { settings: SettingsState };

/** 저장 대기열 (D-149, #463). 설정 PATCH는 항목과 상관없이 바꾼 순서대로 한 번에 하나만 보낸다 */
interface SaveQueue {
  /** 맨 뒤 요청이 끝나는 때. 비어 있으면 null */
  tail: Promise<void> | null;
  /** 답을 기다리는 항목: 마지막에 저장된 값과 가장 최근 변경 */
  waiting: Map<SettingsKey, { saved: unknown; latest: symbol }>;
}
/** store마다 하나 (Promise는 store에 넣을 수 없음) */
const saveQueues = new WeakMap<GetState, SaveQueue>();
const queueOf = (getState: GetState): SaveQueue => {
  const queue = saveQueues.get(getState) ?? { tail: null, waiting: new Map() };
  saveQueues.set(getState, queue);
  return queue;
};

/**
 * 먼저 화면에 반영 → 앞 요청이 끝나면 PATCH(바뀐 항목만).
 * 실패하면 그사이 다시 바뀌지 않은 항목만 마지막에 저장된 값으로 (마지막 값이 이김)
 */
const runSave = async (
  patch: SettingsUpdateRequest,
  { dispatch, getState }: { dispatch: (action: unknown) => unknown; getState: GetState }
): Promise<SaveResult> => {
  if (!allowWrite()) return 'blocked';
  const keys = keysOf(patch);
  const queue = queueOf(getState);
  const { waiting } = queue;
  const id = Symbol('save');
  const current = getState().settings.value;
  keys.forEach((key) => waiting.set(key, { saved: waiting.has(key) ? waiting.get(key)?.saved : current[key], latest: id }));
  dispatch(applySettings(patch));

  const send = () => settingsApi.update(patch).then(
    () => true,
    () => false
  );
  const sending = queue.tail ? queue.tail.then(send) : send();
  const tail = sending.then(() => undefined);
  queue.tail = tail;
  const ok = await sending;
  if (queue.tail === tail) queue.tail = null;

  if (ok) keys.forEach((key) => waiting.set(key, { latest: id, ...waiting.get(key), saved: patch[key] }));
  const settled = keys.filter((key) => waiting.get(key)?.latest === id);
  if (!ok && settled.length > 0) {
    dispatch(applySettings(Object.fromEntries(settled.map((key) => [key, waiting.get(key)?.saved])) as SettingsUpdateRequest));
  }
  settled.forEach((key) => waiting.delete(key));
  if (settled.length === 0) return 'superseded';
  return ok ? 'saved' : 'failed';
};

/** 설정 바꾸기 (사이드바 등): 실패하면 알림으로 안내. 둘러보기는 막힘 안내만 (D-093) */
export const saveSettings = createAsyncThunk<void, SettingsUpdateRequest, ThunkApi>('settings/save', async (patch, api) => {
  const result = await runSave(patch, api);
  if (result === 'failed') api.dispatch(showNotice(SETTINGS_SAVE_FAILED, 'error'));
});

/** 달력 설정 패널용: 결과를 돌려주고 알림은 띄우지 않는다 (패널 위 안내 줄이 알린다, #396 v1.3) */
export const saveSettingsQuietly = createAsyncThunk<SaveResult, SettingsUpdateRequest, ThunkApi>('settings/saveQuietly', (patch, api) =>
  runSave(patch, api)
);

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    applySettings(state, action: PayloadAction<SettingsUpdateRequest>) {
      state.value = { ...state.value, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchSettings.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchSettings.fulfilled, (state, action) => {
        state.status = 'loaded';
        state.value = { ...DEFAULT_SETTINGS, ...action.payload };
      })
      .addCase(fetchSettings.rejected, (state) => {
        state.status = 'failed';
      });
  },
});

export const { applySettings } = settingsSlice.actions;

export const selectSettings = (state: { settings: SettingsState }) => state.settings.value;
/** 주 시작 요일 (SET-01): 월간·주간·목록·미니 달력·주간 목표 Todo가 따른다 */
export const selectWeekStartDay = (state: { settings: SettingsState }) => state.settings.value.weekStartDay;
/** 월간·PC 주간 주차 표시 (D-130). 예전 서버가 안 보내도 fetchSettings가 기본값(true)으로 채운다 (D-136) */
export const selectShowWeekNumbers = (state: { settings: SettingsState }) => state.settings.value.showWeekNumbers;
export const selectSidebarItems = (state: { settings: SettingsState }) => state.settings.value.sidebarItems;
export const selectSidebarOpenSetting = (state: { settings: SettingsState }) => state.settings.value.sidebarOpen;

export default settingsSlice.reducer;
