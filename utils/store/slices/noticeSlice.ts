import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * 화면 아래에 잠깐 뜨는 짧은 안내 (US-03)
 * API 오류·네트워크 오류 등을 화면이 깨지지 않게 알려 준다.
 */
export type NoticeTone = 'error' | 'info';

export interface Notice {
  id: number;
  message: string;
  tone: NoticeTone;
}

interface NoticeState {
  items: Notice[];
  /** 로그인이 끝나 화면을 가린 동안 true — 알림에도 쓰던 내용이 보일 수 있다 (D-158, #542) */
  isHidden: boolean;
}

/** 한 번에 보이는 안내 수. 넘으면 오래된 것부터 지운다 */
const MAX_NOTICES = 3;

let nextNoticeId = 1;

const noticeSlice = createSlice({
  name: 'notice',
  initialState: { items: [], isHidden: false } as NoticeState,
  reducers: {
    showNotice: {
      reducer(state, action: PayloadAction<Notice>) {
        // 빈 문구는 띄우지 않는다 (둘러보기에서 막은 저장 — 따로 안내 창이 뜸, US-40)
        if (!action.payload.message || state.isHidden) return;
        // 같은 문구가 이미 떠 있으면 다시 띄우지 않는다 (연속 실패 시 안내가 쌓이지 않게)
        if (state.items.some((n) => n.message === action.payload.message)) return;
        state.items.push(action.payload);
        if (state.items.length > MAX_NOTICES) state.items.shift();
      },
      prepare(message: string, tone: NoticeTone = 'error') {
        return { payload: { id: nextNoticeId++, message, tone } };
      },
    },
    /** 가리면 떠 있던 알림을 없애고, 가린 동안의 알림은 받지 않는다 */
    hideNotices(state, action: PayloadAction<boolean>) {
      state.isHidden = action.payload;
      if (action.payload) state.items = [];
    },
    dismissNotice(state, action: PayloadAction<number>) {
      state.items = state.items.filter((n) => n.id !== action.payload);
    },
  },
});

export const { showNotice, dismissNotice, hideNotices } = noticeSlice.actions;
/** 계정을 확인하거나 다시 로그인하느라 화면을 가렸는지 */
export const selectIsCovered = (state: { notice: NoticeState }) => state.notice.isHidden;
export const selectNotices = (state: { notice: NoticeState }) => state.notice.items;

export default noticeSlice.reducer;
