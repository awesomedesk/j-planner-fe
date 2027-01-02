"use client";

import { useEffect, useRef, type ReactNode } from 'react';

import { useAppDispatch } from '@/app/hooks';
import ServerDownScreen from '@components/siteNotice/ServerDownScreen';
import { showNotice } from '@store/slices/noticeSlice';
import { setAccountMismatchHandler, setUnauthenticatedHandler } from '@utils/api';
import { loginPathFor } from '@utils/auth/nextPath';
import { RESTORED_TEXT, takeRestoredFromUrl } from '@utils/auth/restored';
import { currentPath, goTo } from '@utils/navigation';

import AccountGuard from './guard/AccountGuard';
import { NEW_GUARD } from './guard/guardState';
import { ABOUT_PATH, useAccountGuard } from './guard/useAccountGuard';
import { useGuardKeys } from './guard/useGuardKeys';
import { useSession } from './useSession';

interface RequireLoginProps {
  children: ReactNode;
  /** false면 다른 회원으로 바뀌었을 때 쓰던 입력을 버린다 (비밀번호가 있는 내 계정 화면, D-159) */
  keepsInput?: boolean;
}

/**
 * RequireLogin - 로그인해야 보이는 앱 화면 (US-34, D-072)
 * - 확인하는 동안에는 아무것도 그리지 않는다 (데이터 요청이 401로 실패하지 않게)
 * - 로그인 안 했으면 `/login?next=<지금 화면>`
 * - 보던 중 세션이 끝나면: 쓰던 글이 없는 조회는 같은 곳으로, **쓰던 글이 있거나 저장이 만료됐으면** 앱을 통째로 숨기고
 *   보호 화면(AccountGuard)에서 다시 로그인하게 한다 (D-156~159, 규칙은 useAccountGuard)
 * - 탭으로 돌아오면 가린 채 같은 회원인지 확인하고, 다른 회원이라는 답을 받으면 계정을 고르게 한다 (D-162·171, #558)
 * - 서버가 확인표를 주지 않으면 회원 자료를 읽지 않고 멈춘다 (D-158)
 * - 서버에 닿지 않으면 로그인 화면으로 보내지 않고 연결 안내·점검 중 화면 + [다시 시도] (D-142)
 */
export default function RequireLogin({ children, keepsInput = true }: RequireLoginProps) {
  const dispatch = useAppDispatch();
  const { status, me, error, isRetrying = false, canCheckAccount, retry } = useSession();
  const isReady = status === 'signedIn' && canCheckAccount === true;
  const { guard, signingIn, onUnauthenticated, onMismatch, actions } = useAccountGuard(isReady);
  const guardRootRef = useRef<HTMLDivElement>(null);
  useGuardKeys(guardRootRef, actions.cancel);

  useEffect(() => {
    if (status === 'signedOut') goTo(loginPathFor(currentPath()));
  }, [status]);

  useEffect(() => {
    if (!isReady) return;
    setUnauthenticatedHandler(onUnauthenticated);
    setAccountMismatchHandler(onMismatch);
    return () => {
      setUnauthenticatedHandler(null);
      setAccountMismatchHandler(null);
    };
  }, [isReady, onUnauthenticated, onMismatch]);

  // 휴면 복원 안내 (US-38): 로그인 뒤 화면 주소의 restored=1 → 한 번 안내하고 주소에서 지운다
  useEffect(() => {
    if (status === 'signedIn' && takeRestoredFromUrl()) dispatch(showNotice(RESTORED_TEXT, 'info'));
  }, [status, dispatch]);

  if (status === 'error') {
    return <ServerDownScreen error={error} isRetrying={isRetrying} onRetry={retry} />;
  }
  if (status !== 'signedIn') return null;
  if (!isReady) {
    return (
      <AccountGuard
        guard={{ ...NEW_GUARD, card: isRetrying ? 'checking' : 'unsupported' }}
        actions={{ ...actions, recheck: retry, exit: () => goTo(ABOUT_PATH) }}
        email=""
        signingIn={null}
        rootRef={guardRootRef}
      />
    );
  }
  return (
    <>
      {/* 숨겨도 그대로 둔다 — 쓰던 글·스크롤이 남게. 흐림·반투명은 쓰지 않는다 (v1.13) */}
      <div className="contents" inert={guard !== null} style={guard ? { visibility: 'hidden' } : undefined}>
        {guard?.isSwitched && !keepsInput ? null : children}
      </div>
      {guard && <AccountGuard guard={guard} actions={actions} email={me?.email ?? ''} signingIn={signingIn} rootRef={guardRootRef} />}
    </>
  );
}
