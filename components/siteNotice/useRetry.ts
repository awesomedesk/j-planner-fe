"use client";

import { useState } from 'react';

export const RETRIED_MESSAGE = '다시 확인했어요.';

/** [다시 시도]: 확인하는 동안 화면은 그대로 두고, 끝나면 결과를 알린다 (v1.10, #510) */
export function useRetry(isRetrying: boolean, retry: () => void) {
  const [asked, setAsked] = useState(false);
  return {
    message: asked && !isRetrying ? RETRIED_MESSAGE : '',
    onRetry: () => {
      setAsked(true);
      retry();
    },
  };
}
