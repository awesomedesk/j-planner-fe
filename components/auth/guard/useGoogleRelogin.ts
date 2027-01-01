import { useRef, useState } from 'react';

import type { Me } from '@/types/api';
import { authApi, toErrorMessage } from '@utils/api';
import { googleResultMessage, signInWithGooglePopup } from '@utils/auth/googleLogin';

/** 팝업 구글 로그인 → 내 정보 → onSignedIn (US-36 AC4). 결과 문구는 06 SITE-05a */
export function useGoogleRelogin(onSignedIn: (me: Me, restored: boolean) => void | Promise<void>) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waitingRef = useRef(false);

  const start = async () => {
    if (waitingRef.current) return;
    waitingRef.current = true;
    setWaiting(true);
    setError(null);
    try {
      const result = await signInWithGooglePopup();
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
    } finally {
      waitingRef.current = false;
      setWaiting(false);
    }
  };

  return { start: () => void start(), waiting, error, clearError: () => setError(null) };
}
