import { useState } from 'react';

import type { Me } from '@/types/api';
import { authApi, toErrorMessage } from '@utils/api';
import { googleResultMessage, signInWithGooglePopup } from '@utils/auth/googleLogin';

import type { GuardActions } from './useAccountGuard';

/** 팝업 구글 로그인 → 내 정보 → onSignedIn (US-36 AC4). 결과 문구는 06 SITE-05a. 겹침은 runSignIn이 막는다 */
export function useGoogleRelogin({ onSignedIn, runSignIn }: Pick<GuardActions, 'onSignedIn' | 'runSignIn'>) {
  const [error, setError] = useState<string | null>(null);

  const send = async (signal: AbortSignal) => {
    setError(null);
    try {
      const result = await signInWithGooglePopup(signal);
      if (!result) return; // 알리지 않고 닫음: 아무 일 없음
      if (!result.ok) {
        setError(googleResultMessage(result.code));
        return;
      }
      let me: Me;
      try {
        me = await authApi.me();
      } catch {
        setError(googleResultMessage('GOOGLE_FAILED')); // 끝났다는데 세션이 없음
        return;
      }
      await onSignedIn(me, result.restored);
    } catch (e) {
      setError(toErrorMessage(e));
    }
  };

  return { start: () => void runSignIn(send), error, clearError: () => setError(null) };
}
