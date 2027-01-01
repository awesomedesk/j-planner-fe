import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import type { Me } from '@/types/api';
import { sessionRenewed } from '@store/slices/authSlice';
import { hideNotices, showNotice } from '@store/slices/noticeSlice';
import { authApi, hasUnknownWrite, holdRequests, releaseRequests, whenReleased, type UnauthenticatedHandler } from '@utils/api';
import { isSameAccount } from '@utils/auth/account';
import { loginPathFor } from '@utils/auth/nextPath';
import { RESTORED_TEXT } from '@utils/auth/restored';
import { currentFocusSpot, returnFocus, type FocusSpot } from '@utils/dom/returnFocus';
import { currentPath, goTo } from '@utils/navigation';
import { hasUnsaved } from '@utils/unsavedWarning';

import type { Guard, SigningIn } from './guardState';

/** 내 계정을 바꾸는 요청. 비밀번호 같은 인증 입력이 있어 남겨 두거나 이어서 보내지 않는다 (D-159) */
const isAccountWrite = (method: string, path: string) => method !== 'GET' && (path === '/me' || path.startsWith('/me/'));

/** 앞선 저장 결과를 모르면 로그인·취소 안내 모두 그것부터 알린다. 쓰던 글이 없어도, 다른 항목이어도 (D-161) */
const requestNow = (fallback: Guard['request']): Guard['request'] => (hasUnknownWrite() ? 'unknown' : fallback);

/**
 * 로그인 만료 보호 (US-34, D-072·156~159, 규칙 v1.13, #542)
 *
 * 가리는 순서: ① 요청을 잠근다(메모 자동 저장 포함) → ② 알림을 없애고 앱을 숨긴다 → ③ 보호 화면에 초점.
 * 순서가 바뀌면 입력칸의 초점이 빠지며 메모 저장이 시작된다.
 *
 * - 쓰던 글이 없는 조회, 내 계정을 바꾸는 요청의 만료는 가리지 않고 로그인 화면으로
 * - 401로 거절된 저장은 취소 없이 원래 계정으로 돌아왔을 때만 이어서 보낸다
 * - 같은 곳의 앞선 저장 결과를 모르면 거절된 저장도 이어서 보내지 않는다 (D-156·161)
 * - 로그인은 한 번에 하나만 보낸다. 취소한 로그인은 늦게 성공해도 가림을 풀지 않는다
 * - 원래 계정을 확인하기 전에는 무엇을 눌러도 가림이 풀리지 않는다
 * 다른 탭에서 계정이 바뀐 것을 알아내는 일은 2단계(#539 계약 뒤)
 */
export function useAccountGuard(me: Me | null) {
  const dispatch = useAppDispatch();
  const [guard, setGuard] = useState<Guard | null>(null);
  /** 늦게 오는 응답이 지금 상태를 보게 */
  const guardRef = useRef<Guard | null>(null);
  /** 401로 거절돼 기다리는 저장들 */
  const waitersRef = useRef<((signedInAgain: boolean) => void)[]>([]);
  const focusRef = useRef<FocusSpot | null>(null);
  /** 진행 중인 로그인. 취소하면 abort — 이메일 로그인은 이미 보냈으므로 끝날 때까지 기다리고, 구글은 팝업을 닫는다 */
  const attemptRef = useRef<AbortController | null>(null);
  const [signingIn, setSigningIn] = useState<SigningIn>(null);

  const update = useCallback((next: Guard | null) => {
    guardRef.current = next;
    setGuard(next);
  }, []);
  const settleSaves = (isResumed: boolean) => {
    const waiters = waitersRef.current;
    waitersRef.current = [];
    waiters.forEach((resolve) => resolve(isResumed));
  };

  const onUnauthenticated = useCallback<UnauthenticatedHandler>(
    async ({ method, path, wasUnknown }) => {
      const isRead = method === 'GET';
      if (!guardRef.current) {
        if ((isRead || isAccountWrite(method, path)) && !hasUnsaved()) {
          goTo(loginPathFor(currentPath()));
          return false;
        }
        holdRequests();
        focusRef.current = currentFocusSpot();
        dispatch(hideNotices(true));
        update({ card: 'login', request: requestNow('view'), isCancelled: false, isSwitched: false, isWrongAgain: false, hasDraft: hasUnsaved() });
      }
      if (isRead) {
        await whenReleased();
        return true;
      }
      const now = guardRef.current;
      if (!now || isAccountWrite(method, path)) return false;
      // 카테고리 이름은 저장 안 한 글로 세지 않지만(D-142), 저장하다 만료됐으면 버릴 때 묻는다 (D-156)
      const hasDraft = now.hasDraft || path.startsWith('/categories');
      if (now.isCancelled || now.isSwitched) {
        // 취소한 뒤 늦게 온 거절: 보내지 않고, 버릴 글이 있다는 것만 반영한다
        if (hasDraft !== now.hasDraft) update({ ...now, hasDraft });
        return false;
      }
      update({ ...now, request: requestNow('save'), hasDraft });
      // 결과를 모르는 저장은 바로 실패로 끝낸다. 기다리게 하면 줄 선 다음 저장이 로그인 뒤에 나간다
      if (wasUnknown) return false;
      return new Promise<boolean>((resolve) => waitersRef.current.push(resolve));
    },
    [dispatch, update]
  );

  /** 로그인을 보내서 계정 확인까지 마칠 때까지 다른 로그인을 막는다 */
  const runSignIn = async (send: (signal: AbortSignal) => Promise<void>) => {
    if (attemptRef.current) return;
    const attempt = new AbortController();
    attemptRef.current = attempt;
    setSigningIn('running');
    try {
      await send(attempt.signal);
    } finally {
      attemptRef.current = null;
      setSigningIn(null);
    }
  };

  const cancelSignIn = () => {
    if (!attemptRef.current) return;
    setSigningIn('cancelled');
    attemptRef.current.abort();
  };

  /** runSignIn 안에서만 부른다 */
  const onSignedIn = async (next: Me, restored: boolean) => {
    const attempt = attemptRef.current;
    if (!guardRef.current || !attempt) return;
    if (!me || !isSameAccount(me, next)) {
      // 다른 계정: 쓰던 것을 그 계정에 저장하지 않는다. 가린 채로 고르게 한다 (D-156)
      settleSaves(false);
      update({ ...guardRef.current, card: 'other', isSwitched: true, isWrongAgain: guardRef.current.isSwitched });
      return;
    }
    // 취소한 로그인: 원래 계정이어도 가린 채로 둔다. 사용자가 직접 다시 로그인한다
    if (attempt.signal.aborted) return;
    await authApi.csrf();
    if (!guardRef.current || attempt.signal.aborted) return;
    dispatch(sessionRenewed(next));
    releaseRequests();
    settleSaves(true);
    dispatch(hideNotices(false));
    update(null);
    // 같은 계정을 확인한 뒤에만 안내 (US-38, D-072)
    if (restored) dispatch(showNotice(RESTORED_TEXT, 'info'));
  };

  const show = (patch: Partial<Guard>) => guardRef.current && update({ ...guardRef.current, ...patch });
  const actions = {
    onSignedIn,
    runSignIn,
    /** [취소]·Esc. 로그인 카드에서는 기다리던 저장을 실패로 끝낸다. 글은 계속 가린다 */
    cancel: () => {
      const now = guardRef.current;
      if (now?.card === 'login') cancelSignIn();
      if (now?.card === 'leave') show({ card: 'held' });
      else if (now?.card === 'confirm') show({ card: 'other' });
      else if (now?.card === 'login' && now.isSwitched) show({ card: 'other', isWrongAgain: false });
      else if (now?.card === 'login') {
        settleSaves(false);
        show({ card: 'held', isCancelled: true, request: requestNow(now.request) });
      }
    },
    relogin: () => show({ card: 'login' }),
    askLeave: () => show({ card: 'leave' }),
    leave: () => goTo(loginPathFor(currentPath())),
    /** 쓰던 글이 없으면 묻지 않고 연다 */
    openThis: () => (guardRef.current?.card === 'other' && guardRef.current.hasDraft ? show({ card: 'confirm' }) : goTo(currentPath())),
  };

  // 되살린 뒤 쓰던 자리로 초점 (스크롤은 그대로)
  const isGuarded = guard !== null;
  useLayoutEffect(() => {
    if (isGuarded || !focusRef.current) return;
    const spot = focusRef.current;
    focusRef.current = null;
    spot.el.focus({ preventScroll: true });
    if (document.activeElement !== spot.el) returnFocus(spot);
  }, [isGuarded]);

  // 화면을 떠나면 잠금도 푼다
  useEffect(
    () => () => {
      if (!guardRef.current) return;
      guardRef.current = null;
      releaseRequests();
      dispatch(hideNotices(false));
    },
    [dispatch]
  );

  return { guard, signingIn, onUnauthenticated, actions };
}

export type GuardActions = ReturnType<typeof useAccountGuard>['actions'];
