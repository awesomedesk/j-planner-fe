import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { Me } from '@/types/api';
import { authApi, isApiError, type ApiError } from '@utils/api';

import type { RootState } from '../store';

/**
 * 로그인 상태 (US-34)
 * - idle: 아직 확인 안 함 · checking: 확인 중
 * - signedIn: 로그인함(me 있음) · signedOut: 로그인 안 함
 * - error: 서버에 닿지 않아 모름 (로그인 화면으로 보내지 않고 다시 시도하게). 다시 확인하는 동안에도 error로 두고
 *   isRetrying만 켠다 — 안내 화면이 비지 않게 (#510)
 */
export type AuthStatus = 'idle' | 'checking' | 'signedIn' | 'signedOut' | 'error';

/** 로그인 확인이 실패한 이유 (점검 중과 연결 실패를 나눔, D-142) */
export interface SessionError {
  code: ApiError['code'];
  /** 점검이 끝나는 시각 (ms) */
  retryAt?: number;
}

interface AuthState {
  status: AuthStatus;
  me: Me | null;
  error?: SessionError;
  isRetrying?: boolean;
}

const initialState: AuthState = { status: 'idle', me: null };

/** 앱을 열 때: CSRF 쿠키를 받고(GET /auth/csrf) 로그인했는지 확인(GET /me) — 08 13-1·13-4 */
export const checkSession = createAsyncThunk<Me | null, void, { state: RootState; rejectValue: SessionError }>(
  'auth/checkSession',
  async (_, { rejectWithValue }) => {
    try {
      await authApi.csrf();
      return await authApi.me();
    } catch (error) {
      if (!isApiError(error)) throw error;
      if (error.status === 401) return null;
      return rejectWithValue({ code: error.code, retryAt: error.retryAt });
    }
  },
  { condition: (_, { getState }) => getState().auth.status !== 'checking' && !getState().auth.isRetrying }
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    /** 작성 중 세션이 끝나 같은 계정으로 다시 로그인했을 때 (D-072) */
    sessionRenewed: (state, action: PayloadAction<Me>) => {
      state.me = action.payload;
      state.status = 'signedIn';
    },
    /** 내 계정에서 이름·로그인 수단이 바뀌었을 때 서버 응답으로 (US-37) — 헤더 이름도 같이 바뀐다 */
    meUpdated: (state, action: PayloadAction<Me>) => {
      if (state.status === 'signedIn') state.me = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(checkSession.pending, (state) => {
        if (state.status === 'error') state.isRetrying = true;
        else state.status = 'checking';
      })
      .addCase(checkSession.fulfilled, (state, action) => {
        state.me = action.payload;
        state.status = action.payload ? 'signedIn' : 'signedOut';
        delete state.error;
        delete state.isRetrying;
      })
      .addCase(checkSession.rejected, (state, action) => {
        state.status = 'error';
        state.error = action.payload;
        delete state.isRetrying;
      });
  },
});

export const { sessionRenewed, meUpdated } = authSlice.actions;

export const selectAuth = (state: RootState) => state.auth;

export default authSlice.reducer;
