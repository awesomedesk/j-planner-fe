"use client";

import { useEffect } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { showNotice } from '@store/slices/noticeSlice';
import { logger } from '@env/config';

import { isApiError, systemApi } from '@utils/api';

/** 서버에 닿지 않을 때 안내 */
export const SERVER_UNREACHABLE_MESSAGE = '서버에 연결할 수 없어요. 잠시 후 다시 시도하세요.';

/** 점검 중(503 MAINTENANCE)일 때 (D-142) */
export const SERVER_MAINTENANCE_MESSAGE = '지금은 점검 중이에요.';
/** 로그인 확인을 직접 하고 연결 안내 화면을 보여주는 화면 — 같은 뜻의 안내가 겹치지 않게 (v1.10, #510) */
const PAGES_WITH_DOWN_SCREEN = ['/', '/me'];

/**
 * ServerStatusCheck - 앱을 열 때 서버 상태를 한 번 확인한다 (US-03)
 * 연결이 안 되면 짧은 안내만 띄우고 화면은 그대로 쓴다.
 */
export default function ServerStatusCheck() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (PAGES_WITH_DOWN_SCREEN.includes(window.location.pathname)) return;
    systemApi
      .checkHealth()
      .then(() => logger.info('Server status: OK'))
      .catch((error) => {
        logger.warn('Server status check failed', isApiError(error) ? { status: error.status, code: error.code } : error);
        const isMaintenance = isApiError(error) && error.code === 'MAINTENANCE';
        dispatch(showNotice(isMaintenance ? SERVER_MAINTENANCE_MESSAGE : SERVER_UNREACHABLE_MESSAGE, 'error'));
      });
  }, [dispatch]);

  return null;
}
