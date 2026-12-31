import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { loadNoticeFile, type SiteNotice } from '@utils/siteNotice/siteNotice';
import type { NoticeClose } from '@utils/storage/noticeCloseStorage';

import type { RootState } from '../store';

/**
 * 홈페이지 공지 (D-142, #510). 화면 아래 짧은 안내는 noticeSlice로 다른 것이다.
 * - idle: 아직 안 받음 · loading: 처음 받는 중 · ready: 받음(notice가 null이면 공지 없음) · failed: 못 받음
 * - 다시 받는 동안에는 앞 상태를 두고 isLoading만 켠다 (화면이 비지 않게)
 */
interface SiteNoticeState {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  isLoading: boolean;
  notice: SiteNotice | null;
  /** 이번에 닫은 것 (저장소를 못 쓰는 브라우저에서도 닫혀 있게) */
  closed: NoticeClose | null;
}

const initialState: SiteNoticeState = { status: 'idle', isLoading: false, notice: null, closed: null };

export const loadSiteNotice = createAsyncThunk<SiteNotice | null, void, { state: RootState }>('siteNotice/load', () => loadNoticeFile(), {
  condition: (_, { getState }) => !getState().siteNotice.isLoading,
});

const siteNoticeSlice = createSlice({
  name: 'siteNotice',
  initialState,
  reducers: {
    siteNoticeClosed: (state, action: PayloadAction<NoticeClose>) => {
      state.closed = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadSiteNotice.pending, (state) => {
        state.isLoading = true;
        if (state.status === 'idle') state.status = 'loading';
      })
      .addCase(loadSiteNotice.fulfilled, (state, action) => {
        state.isLoading = false;
        state.status = 'ready';
        state.notice = action.payload;
      })
      .addCase(loadSiteNotice.rejected, (state) => {
        state.isLoading = false;
        // 이미 받아 둔 공지가 있으면 그대로 보여준다
        if (state.status !== 'ready') state.status = 'failed';
      });
  },
});

export const { siteNoticeClosed } = siteNoticeSlice.actions;

export const selectSiteNotice = (state: RootState) => state.siteNotice;

export default siteNoticeSlice.reducer;
