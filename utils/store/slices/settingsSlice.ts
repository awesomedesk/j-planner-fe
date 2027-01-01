import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { Me, Settings, SettingsUpdateRequest } from '@/types/api';

import { isApiError, isRequestIntercepted, settingsApi, toErrorMessage } from '@utils/api';
import { allowWrite } from '@utils/api/demo/demoBackend';

import { showNotice } from './noticeSlice';

/**
 * 설정 (08 §9 `/settings`, D-024·029). 사이드바 순서·표시·열림(US-19~21)과 달력 설정(US-26)이 같이 쓴다.
 * 바꾸면 화면에 먼저 반영하고 바뀐 항목만 PATCH, 거절되면 그 항목만 마지막에 저장된 값으로 되돌린다 (SET-05).
 * 응답을 못 받으면 줄이 빈 뒤 한 번 다시 읽는다 (D-149).
 */

/** 서버 기본값과 같다 (08 §9 표) */
export const DEFAULT_SETTINGS: Settings = {
  weekStartDay: 'SUN',
  startView: 'MONTH',
  timeFormat: '24H',
  slotMinutes: 60,
  showWeekNumbers: true,
  showSmallTodoCheckboxes: true,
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
  /** 서버가 작은 Todo 체크칸 설정을 아는지. 읽은 설정에 항목이 있을 때만 true → 선택란을 보인다 (D-155) */
  supportsSmallTodoCheckboxes: boolean;
  status: 'idle' | 'loading' | 'loaded' | 'failed';
}

const initialState: SettingsState = { value: DEFAULT_SETTINGS, supportsSmallTodoCheckboxes: false, status: 'idle' };

type SettingsKey = keyof Settings;
const keysOf = (patch: SettingsUpdateRequest) => Object.keys(patch) as SettingsKey[];
const pick = (settings: Settings, keys: SettingsKey[]): SettingsUpdateRequest =>
  Object.fromEntries(keys.map((key) => [key, settings[key]])) as SettingsUpdateRequest;

/** 이 항목을 모르는 예전 서버는 PATCH를 무시하고 200을 준다 → 읽은 값·저장 응답에 정말 있는지 본다 (08 §9, D-155) */
const SMALL_TODO = 'showSmallTodoCheckboxes';
/** 읽은 설정. 빠진 항목은 기본값으로 채우되, 작은 Todo 체크칸이 정말 있었는지는 따로 남긴다 (실제 false와 누락을 구분) */
const readSettings = (received: Partial<Settings>) => {
  const isSupported = typeof received[SMALL_TODO] === 'boolean';
  const value: Settings = { ...DEFAULT_SETTINGS, ...received };
  return { isSupported, value: isSupported ? value : { ...value, [SMALL_TODO]: DEFAULT_SETTINGS[SMALL_TODO] } };
};

/**
 * 저장 결과 (#463, D-149)
 * - superseded: 답을 받기 전에 같은 항목을 또 바꿈(뒤 요청이 화면·안내를 맡음), 또는 계정이 바뀌거나 둘러보기로 가서 버림
 * - rechecked: 응답을 못 받아 설정을 다시 읽음. 읽은 시점의 값일 뿐이라 저장됐다고 하지 않는다
 * - unconfirmed: 다시 읽기도 실패해 저장 여부를 모름
 */
export type SaveResult = 'saved' | 'failed' | 'blocked' | 'superseded' | 'rechecked' | 'unconfirmed';

export const SETTINGS_UNCONFIRMED = '저장 여부를 확인하지 못했어요. 새로고침해서 확인해 주세요.';
export const SETTINGS_RECHECKED = '응답이 없어 설정을 다시 불러왔어요. 불러온 때의 값이라 새로고침하면 달라질 수 있어요.';

/** auth는 계정이 바뀌었는지 볼 때만 쓴다 (settings만 있는 store에서도 쓸 수 있게 선택) */
type SaveState = { settings: SettingsState; auth?: { me: Me | null } };
type ThunkApi = { state: SaveState };
type GetState = () => SaveState;

/** 저장 대기열 (D-149, #463). 설정 PATCH는 항목과 상관없이 바꾼 순서대로 한 번에 하나만 보낸다 */
interface SaveQueue {
  account: string | undefined;
  /** 계정이 바뀌거나 둘러보기로 가서 버린 줄. 다시 쓰지 않는다 */
  isDropped: boolean;
  /** 맨 뒤 요청이 끝나는 때. 비어 있으면 null */
  tail: Promise<void> | null;
  /** 바꿀 때마다 1씩. 다시 읽는 동안 새 변경이 있었는지 본다 */
  version: number;
  latest: Map<SettingsKey, symbol>;
  /** 답을 기다리거나 저장 여부를 모르는 항목의, 마지막으로 저장이 확인된 값 */
  confirmed: Map<SettingsKey, unknown>;
  /** 응답을 못 받아 저장 여부를 모르는 항목 */
  lost: Set<SettingsKey>;
  /** 줄이 비면 할 다시 읽기의 결과. 할 일이 없으면 null */
  recheck: { promise: Promise<SaveResult>; resolve: (result: SaveResult) => void } | null;
}
/** store마다 하나 (Promise는 store에 넣을 수 없음) */
const saveQueues = new WeakMap<GetState, SaveQueue>();

const accountOf = (getState: GetState) => getState().auth?.me?.email.trim().toLowerCase();

/** 계정이 바뀌었거나 버린 줄이면 새 줄로 시작한다 (앞 요청이 끝나기를 기다리는 것만 이어받음) */
const queueOf = (getState: GetState): SaveQueue => {
  const account = accountOf(getState);
  const before = saveQueues.get(getState);
  if (before && before.account === account && !before.isDropped) return before;
  const queue: SaveQueue = { account, isDropped: false, tail: before?.tail ?? null, version: 0, latest: new Map(), confirmed: new Map(), lost: new Set(), recheck: null };
  saveQueues.set(getState, queue);
  return queue;
};

/** 서버가 처리했는지 알 수 없는 실패: 시간 초과·연결 끊김·읽을 수 없는 응답, 중간 서버가 대신 답한 502·504 */
const isResultUnknown = (error: unknown) => !isApiError(error) || error.status === 0 || error.status === 502 || error.status === 504;

const newRecheck = (): NonNullable<SaveQueue['recheck']> => {
  let resolve: (result: SaveResult) => void = () => undefined;
  const promise = new Promise<SaveResult>((done) => (resolve = done));
  return { promise, resolve };
};
const finishRecheck = (queue: SaveQueue, result: SaveResult) => {
  queue.recheck?.resolve(result);
  queue.recheck = null;
};

const dropQueue = (queue: SaveQueue): SaveResult => {
  queue.isDropped = true;
  finishRecheck(queue, 'superseded');
  return 'superseded';
};

/** 줄이 빈 뒤 한 번 읽어 저장 여부를 모르는 항목만 맞춘다. 그사이 새로 바꿨으면 버리고, 그 변경이 끝난 뒤 다시 읽는다 */
const runRecheck = async (queue: SaveQueue, isStale: () => boolean, dispatch: (action: unknown) => unknown) => {
  const { version, lost, confirmed } = queue;
  const value = await settingsApi.get().catch(() => null);
  if (isStale()) return void dropQueue(queue);
  if (queue.version !== version) return;
  if (!value) {
    // 숨김이 저장됐는지 모르면 선택란 없이 표시로 동작한다 (D-155)
    if (lost.has(SMALL_TODO)) {
      dispatch(applySettings({ [SMALL_TODO]: DEFAULT_SETTINGS[SMALL_TODO] }));
      dispatch(smallTodoCheckboxSupportRead(false));
    }
    return finishRecheck(queue, 'unconfirmed');
  }
  const read = readSettings(value);
  dispatch(applySettings(pick(read.value, [...lost, SMALL_TODO])));
  dispatch(smallTodoCheckboxSupportRead(read.isSupported));
  lost.forEach((key) => confirmed.delete(key));
  lost.clear();
  finishRecheck(queue, 'rechecked');
};

/**
 * 먼저 화면에 반영 → 앞 요청이 끝나면 PATCH(바뀐 항목만).
 * - 거절: 그사이 다시 바뀌지 않은 항목만 마지막에 저장된 값으로 (마지막 값이 이김)
 * - 응답을 못 받음: 다시 보내지 않고 고른 값을 둔 채, 줄이 비면 한 번 읽어 맞춘다
 */
const runSave = async (
  patch: SettingsUpdateRequest,
  { dispatch, getState }: { dispatch: (action: unknown) => unknown; getState: GetState }
): Promise<SaveResult> => {
  if (!allowWrite()) return 'blocked';
  const keys = keysOf(patch);
  const queue = queueOf(getState);
  const { latest, confirmed, lost } = queue;
  const isStale = () => queue.isDropped || isRequestIntercepted() || accountOf(getState) !== queue.account;
  const id = Symbol('save');
  const mine = () => keys.filter((key) => latest.get(key) === id);

  queue.version += 1;
  const current = getState().settings.value;
  keys.forEach((key) => {
    if (!confirmed.has(key)) confirmed.set(key, current[key]);
    latest.set(key, id);
  });
  dispatch(applySettings(patch));

  const send = async (): Promise<'saved' | 'ignored' | 'rejected' | 'lost' | 'stale'> => {
    if (isStale()) return 'stale';
    try {
      const reply: Partial<Settings> | null | undefined = await settingsApi.update(patch);
      if (isStale()) return 'stale';
      return SMALL_TODO in patch && reply?.[SMALL_TODO] !== patch[SMALL_TODO] ? 'ignored' : 'saved';
    } catch (error) {
      if (isStale()) return 'stale';
      return isResultUnknown(error) ? 'lost' : 'rejected';
    }
  };
  const sending = queue.tail ? queue.tail.then(send) : send();
  const tail = sending.then(() => undefined);
  queue.tail = tail;
  const outcome = await sending;
  if (queue.tail === tail) queue.tail = null;

  if (outcome === 'stale') return dropQueue(queue);
  if (outcome === 'lost') {
    keys.forEach((key) => lost.add(key));
    queue.recheck ??= newRecheck();
  }
  // ignored: 응답은 왔지만 작은 Todo 체크칸만 저장되지 않았다 (D-155)
  const savedKeys = outcome === 'saved' ? keys : outcome === 'ignored' ? keys.filter((key) => key !== SMALL_TODO) : [];
  savedKeys.forEach((key) => confirmed.set(key, patch[key]));
  if (!queue.recheck) savedKeys.forEach((key) => lost.delete(key));
  const reverted = outcome === 'rejected' || outcome === 'ignored' ? mine().filter((key) => !savedKeys.includes(key)) : [];
  if (reverted.length > 0) {
    dispatch(applySettings(Object.fromEntries(reverted.map((key) => [key, confirmed.get(key)])) as SettingsUpdateRequest));
  }

  const isUnsure = keys.some((key) => lost.has(key));
  const recheck = isUnsure ? queue.recheck?.promise : undefined;
  if (queue.recheck && !queue.tail) void runRecheck(queue, isStale, dispatch);
  mine().forEach((key) => {
    if (!lost.has(key)) confirmed.delete(key);
  });
  const answer = recheck ? await recheck : outcome === 'saved' ? 'saved' : isUnsure ? 'unconfirmed' : 'failed';
  // 다시 읽었어도 이 항목이 없으면 저장 여부는 모른다 (D-155)
  const isStillUnknown = answer === 'rechecked' && SMALL_TODO in patch && !getState().settings.supportsSmallTodoCheckboxes;
  const result: SaveResult = isStillUnknown ? 'unconfirmed' : answer;
  return mine().length > 0 ? result : 'superseded';
};

/**
 * 설정 읽기. 저장을 기다리거나 결과를 모르는 항목, 읽는 동안 바꾸거나 저장이 끝난 항목은 지금 값을 둔다 —
 * 응답이 저장 전의 값일 수 있다 (#516). 남은 저장이 없을 때 시작한 읽기는 새로고침처럼 모두 읽은 값으로 (#521). 읽는 동안 계정이 바뀌었거나 둘러보기를 드나들었으면 응답을 버린다
 */
export const fetchSettings = createAsyncThunk<Settings, void, { state: SaveState; rejectValue: string }>(
  'settings/fetch',
  async (_, { dispatch, getState, rejectWithValue }) => {
    const isDemo = isRequestIntercepted();
    const account = accountOf(getState);
    const isStale = () => isRequestIntercepted() !== isDemo || accountOf(getState) !== account;
    const queue = queueOf(getState);
    const { latest, confirmed, lost } = queue;
    const isIdleAtStart = !queue.tail && !queue.recheck;
    const versionAtStart = queue.version;
    const savingAtStart = new Set(confirmed.keys());
    const latestAtStart = new Map(latest);
    try {
      const { value, isSupported } = readSettings(await settingsApi.get());
      if (isStale()) return rejectWithValue('');
      const current = getState().settings.value;
      // 남은 저장 없이 시작해 그대로 끝난 읽기는 새로고침과 같다 → 저장 여부를 모르던 항목도 읽은 값으로 (#521)
      const isLikeReload = isIdleAtStart && queue.version === versionAtStart;
      if (isLikeReload && !isDemo) {
        confirmed.clear();
        lost.clear();
      }
      const kept = isDemo || isLikeReload
        ? []
        : keysOf(current).filter((key) => savingAtStart.has(key) || confirmed.has(key) || latest.get(key) !== latestAtStart.get(key));
      const next: Settings = { ...value, ...pick(current, kept) };
      // 고르는 것과 반영을 한 번에 — 그 사이 저장 결과가 끼어들지 않게
      dispatch(applySettings(next));
      if (!kept.includes(SMALL_TODO)) dispatch(smallTodoCheckboxSupportRead(isSupported));
      return next;
    } catch (error) {
      if (isStale()) return rejectWithValue('');
      const message = toErrorMessage(error);
      dispatch(showNotice(message, 'error'));
      return rejectWithValue(message);
    }
  }
);

/** 저장됐다고 할 수 없는 결과를 화면 알림으로 (사이드바, 달력 설정 화면을 떠난 뒤 #521) */
export const noticeOfSaveResult = (result: SaveResult) => {
  if (result === 'failed') return showNotice(SETTINGS_SAVE_FAILED, 'error');
  if (result === 'unconfirmed') return showNotice(SETTINGS_UNCONFIRMED, 'error');
  if (result === 'rechecked') return showNotice(SETTINGS_RECHECKED, 'info');
  return null;
};

/** 설정 바꾸기 (사이드바 등): 실패하면 알림으로 안내. 둘러보기는 막힘 안내만 (D-093) */
export const saveSettings = createAsyncThunk<void, SettingsUpdateRequest, ThunkApi>('settings/save', async (patch, api) => {
  const result = await runSave(patch, api);
  const notice = noticeOfSaveResult(result);
  if (notice) api.dispatch(notice);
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
    /** 읽은 설정에 작은 Todo 체크칸 항목이 있었는지 (D-155) */
    smallTodoCheckboxSupportRead(state, action: PayloadAction<boolean>) {
      state.supportsSmallTodoCheckboxes = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchSettings.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchSettings.fulfilled, (state) => {
        state.status = 'loaded'; // 값은 fetchSettings가 applySettings로 이미 반영
      })
      .addCase(fetchSettings.rejected, (state) => {
        state.status = 'failed';
      });
  },
});

export const { applySettings, smallTodoCheckboxSupportRead } = settingsSlice.actions;

export const selectSettings = (state: { settings: SettingsState }) => state.settings.value;
/** 주 시작 요일 (SET-01): 월간·주간·목록·미니 달력·주간 목표 Todo가 따른다 */
export const selectWeekStartDay = (state: { settings: SettingsState }) => state.settings.value.weekStartDay;
/** 월간·PC 주간 주차 표시 (D-130). 예전 서버가 안 보내도 fetchSettings가 기본값(true)으로 채운다 (D-136) */
export const selectShowWeekNumbers = (state: { settings: SettingsState }) => state.settings.value.showWeekNumbers;
/** 시간표의 작은 칸에도 Todo 체크칸을 그릴지 (D-154) */
export const selectShowSmallTodoCheckboxes = (state: { settings: SettingsState }) => state.settings.value.showSmallTodoCheckboxes;
/** 달력 설정에 작은 Todo 체크칸 선택란을 보일지 (D-155) */
export const selectSupportsSmallTodoCheckboxes = (state: { settings: SettingsState }) => state.settings.supportsSmallTodoCheckboxes;
export const selectSidebarItems = (state: { settings: SettingsState }) => state.settings.value.sidebarItems;
export const selectSidebarOpenSetting = (state: { settings: SettingsState }) => state.settings.value.sidebarOpen;

export default settingsSlice.reducer;
