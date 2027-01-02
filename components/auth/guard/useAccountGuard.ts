import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useAppDispatch } from '@/app/hooks';
import type { Me } from '@/types/api';
import { loadSettings } from '@components/app/loadSettings';
import { accountRecovered, sessionRenewed } from '@store/slices/authSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { hideNotices, showNotice } from '@store/slices/noticeSlice';
import {
  ApiError,
  authApi,
  hasPendingWrite,
  hasUnknownWrite,
  holdRequests,
  releaseRequests,
  whenReleased,
  type AccountAnswer,
  type AccountMismatch,
  type UnauthenticatedHandler,
} from '@utils/api';
import { announceGoogleLogin, forgetGoogleLogin, onLoginChange } from '@utils/auth/loginChange';
import { loginPathFor } from '@utils/auth/nextPath';
import { RESTORED_TEXT } from '@utils/auth/restored';
import { currentFocusSpot, returnFocus, type FocusSpot } from '@utils/dom/returnFocus';
import { currentPath, goTo } from '@utils/navigation';
import { hasAnyDraft, hasUnsaved } from '@utils/unsavedWarning';

import { NEW_GUARD, type Guard, type SigningIn } from './guardState';

/** 확인하지 못한 화면에서 나가는 곳. 로그인 화면은 세션이 남아 있으면 달력으로 되돌아와서 쓰지 않는다 (D-162) */
export const ABOUT_PATH = '/about';

/** 내 계정을 바꾸는 요청. 비밀번호 같은 인증 입력이 있어 남겨 두거나 이어서 보내지 않는다 (D-159) */
const isAccountWrite = (method: string, path: string) => method !== 'GET' && (path === '/me' || path.startsWith('/me/'));

/** 카테고리 이름은 저장 안 한 글로 세지 않지만(D-142), 저장하다 막혔으면 버릴 때 묻는다 (D-156) */
const isCategoryWrite = (method: string, path: string) => method !== 'GET' && path.startsWith('/categories');

const isHidden = () => document.visibilityState === 'hidden';

/** 앞선 저장 결과를 모르면 로그인·취소 안내 모두 그것부터 알린다. 쓰던 글이 없어도, 다른 항목이어도 (D-161) */
const requestNow = (fallback: Guard['request']): Guard['request'] => (hasUnknownWrite() ? 'unknown' : fallback);

/**
 * 로그인 만료·계정 전환 보호 (US-34·44, D-072·156~162·171, 규칙 v1.13, #542·#558)
 *
 * 가리는 순서: ① 요청을 잠근다(메모 자동 저장 포함) → ② 알림을 없애고 앱을 숨긴다 → ③ 보호 화면에 초점.
 * 순서가 바뀌면 입력칸의 초점이 빠지며 메모 저장이 시작된다.
 *
 * - 쓰던 글이 없는 조회, 내 계정을 바꾸는 요청의 만료는 가리지 않고 로그인 화면으로
 * - 401로 거절된 저장은 취소 없이 원래 계정으로 돌아왔을 때만 이어서 보낸다
 * - 같은 곳의 앞선 저장 결과를 모르면 거절된 저장도 이어서 보내지 않는다 (D-156·161)
 * - 로그인은 한 번에 하나만 보낸다. 취소한 로그인은 늦게 성공해도 가림을 풀지 않는다
 * - 원래 계정을 확인하기 전에는 무엇을 눌러도 가림이 풀리지 않는다
 *
 * 같은 회원인지 (08 13-9)
 * - 이메일로 견주지 않는다. 처음 확인표로 묻는 전용 확인이 같은 회원(204)이라고 할 때만 가림을 푼다
 * - 묻는 때는 정해져 있다: 다시 로그인한 뒤, 탭으로 돌아왔을 때(먼저 가리고 묻는다). 실패하면 사용자가 [다시 확인]을 누른다
 * - 어느 요청이든 409·428을 받으면 가린다. 그 요청은 실패로 끝나고 다시 보내지 않는다
 * - 다른 탭에서 로그인이 바뀌었다는 알림을 숨은 탭이 받아도 한 번 묻는다 (D-180, useEffect의 onLoginChange)
 * - 묻는 사이 새 소식(다시 돌아옴, 다른 회원이라는 답)이 있으면 그 전에 시작한 확인의 204는 믿지 않는다
 */
export function useAccountGuard(isActive: boolean) {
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

  /** 계정이 바뀌었을 수 있는 일(탭 복귀, 회원 불일치 답)의 횟수 */
  const newsRef = useRef(0);
  /** 지금 기다리는 확인. 더 확실한 답이 오면 비워서 늦은 답을 버린다 */
  const checkRef = useRef<symbol | null>(null);
  /** 로그인은 됐지만 아직 회원을 확인하지 못한 내 정보 */
  const renewalRef = useRef<{ me: Me; restored: boolean } | null>(null);
  /** 회원이 맞지 않아 못 읽은 조회들 → 돌아오면 화면이 다시 읽는다 */
  const missedReadsRef = useRef(new Set<string>());

  /** 탭으로 돌아온 횟수. 숨은 동안 시작한 확인이 그사이 돌아왔는지 본다 */
  const returnsRef = useRef(0);
  /** 숨은 동안 가려 두었다 → 돌아오면 그때의 회원을 묻는다 */
  const isForReturnRef = useRef(false);

  const update = useCallback((next: Guard | null) => {
    guardRef.current = next;
    setGuard(next);
  }, []);
  const settleSaves = useCallback((isResumed: boolean) => {
    const waiters = waitersRef.current;
    waitersRef.current = [];
    waiters.forEach((resolve) => resolve(isResumed));
  }, []);

  /** 가린다. 순서를 지킨다: 요청 잠금 → 알림 → 화면 */
  const cover = useCallback(
    (next: Pick<Guard, 'card'> & Partial<Guard>) => {
      holdRequests();
      focusRef.current = currentFocusSpot();
      dispatch(hideNotices(true));
      update({ ...NEW_GUARD, request: requestNow('view'), hasDraft: hasUnsaved(), ...next });
    },
    [dispatch, update]
  );

  /** 같은 회원이라는 답(204)을 받은 바로 그때만 부른다 */
  const uncover = useCallback(() => {
    const renewal = renewalRef.current;
    renewalRef.current = null;
    if (renewal) dispatch(sessionRenewed(renewal.me));
    releaseRequests();
    settleSaves(true);
    dispatch(hideNotices(false));
    update(null);
    // 같은 계정을 확인한 뒤에만 안내 (US-38, D-072)
    if (renewal?.restored) dispatch(showNotice(RESTORED_TEXT, 'info'));
    const missed = missedReadsRef.current;
    if (missed.size === 0) return;
    missedReadsRef.current = new Set();
    dispatch(accountRecovered());
    if (missed.has('/categories')) void dispatch(fetchCategories());
    if (missed.has('/settings')) void loadSettings(dispatch);
  }, [dispatch, settleSaves, update]);

  /** 다른 회원: 쓰던 것을 그 계정에 저장하지 않는다. 가린 채로 고르게 한다 (D-156) */
  const showOther = useCallback(
    (patch: Partial<Guard> = {}) => {
      if (!guardRef.current) return;
      checkRef.current = null;
      renewalRef.current = null;
      settleSaves(false);
      update({ ...guardRef.current, isWrongAgain: false, ...patch, card: 'other', isSwitched: true });
    },
    [settleSaves, update]
  );

  /** 전용 확인을 묻는다. 묻는 사이 새 소식이 있었으면 같은 회원이라는 답은 버리고 다시 묻는다 */
  const askAccount = useCallback(async (): Promise<AccountAnswer> => {
    for (;;) {
      const news = newsRef.current;
      const answer = await authApi.checkAccount();
      if (answer !== 'same' || news === newsRef.current) return answer;
    }
  }, []);

  const applyAnswer = useCallback(
    (answer: AccountAnswer) => {
      const now = guardRef.current;
      if (!now) return;
      if (answer === 'same') uncover();
      else if (answer === 'changed') showOther();
      else if (answer === 'failed') update({ ...now, card: 'checkFailed', isBack: false });
      else if (answer === 'signedOut') {
        renewalRef.current = null;
        if (now.hasDraft || waitersRef.current.length > 0) update({ ...now, card: 'login' });
        else goTo(loginPathFor(currentPath()));
      } else {
        settleSaves(false);
        update({ ...now, card: answer, isBack: false });
      }
    },
    [settleSaves, showOther, uncover, update]
  );

  /** 가린 채 '확인 중' 카드에서 묻는다. prepare = 묻기 전에 할 일 */
  const check = useCallback(
    async (prepare?: () => Promise<void>) => {
      const id = Symbol('check');
      checkRef.current = id;
      let answer: AccountAnswer = 'failed';
      try {
        await prepare?.();
        answer = await askAccount();
      } catch {
        // 준비에 실패하면 확인하지 못한 것
      }
      if (checkRef.current !== id) return;
      checkRef.current = null;
      applyAnswer(answer);
    },
    [applyAnswer, askAccount]
  );

  /** 화면을 새로 열면 잃는 것이 있는지. 결과를 모르는 저장처럼 판단할 수 없는 것도 있는 것으로 본다 (D-180) */
  const hasWork = useCallback(() => {
    const now = guardRef.current;
    const isKept = now !== null && (now.hasDraft || now.request !== 'view');
    return isKept || hasAnyDraft() || hasPendingWrite() || hasUnknownWrite() || waitersRef.current.length > 0 || attemptRef.current !== null;
  }, []);

  /** 어느 요청이 409·428을 받았을 때 (08 13-9) */
  const onMismatch = useCallback(
    ({ kind, method, path, isLate }: AccountMismatch) => {
      newsRef.current += 1;
      if (method === 'GET') missedReadsRef.current.add(path);
      const now = guardRef.current;
      const hasDraft = isCategoryWrite(method, path) || (now?.hasDraft ?? hasUnsaved());
      if (!now) {
        if (isLate) {
          // 가렸다 풀기 전에 보낸 요청의 늦은 답: 지금 회원은 모르므로 다시 확인한다
          cover({ card: 'checking', hasDraft });
          void check();
        } else cover({ card: kind === 'changed' ? 'other' : 'outdated', isSwitched: kind === 'changed', hasDraft });
        return;
      }
      if (kind === 'outdated' && now.card === 'checking') {
        checkRef.current = null;
        settleSaves(false);
        update({ ...now, card: 'outdated', hasDraft });
      } else if (kind === 'changed' && !now.isSwitched && !attemptRef.current) showOther({ hasDraft });
      else if (hasDraft !== now.hasDraft) update({ ...now, hasDraft });
    },
    [check, cover, settleSaves, showOther, update]
  );

  const onUnauthenticated = useCallback<UnauthenticatedHandler>(
    async ({ method, path, wasUnknown }) => {
      const isRead = method === 'GET';
      if (!guardRef.current) {
        if ((isRead || isAccountWrite(method, path)) && !hasUnsaved()) {
          goTo(loginPathFor(currentPath()));
          return false;
        }
        cover({ card: 'login' });
      }
      if (isRead) {
        await whenReleased();
        return true;
      }
      const now = guardRef.current;
      if (!now || isAccountWrite(method, path)) return false;
      const hasDraft = now.hasDraft || isCategoryWrite(method, path);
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
    [cover, update]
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

  /** runSignIn 안에서만 부른다. 던진 오류는 로그인 카드의 오류 줄에 보인다 */
  const onSignedIn = async (next: Me, restored: boolean) => {
    const attempt = attemptRef.current;
    if (!guardRef.current || !attempt) return;
    if (!attempt.signal.aborted) await authApi.csrf();
    // 취소했어도 다른 계정으로 로그인됐는지는 알아야 한다 (D-163)
    const answer = await askAccount();
    if (!guardRef.current) return;
    if (answer === 'changed') {
      showOther({ isWrongAgain: guardRef.current.isSwitched });
      return;
    }
    // 취소한 로그인: 원래 계정이어도 가린 채로 둔다. 사용자가 직접 다시 로그인한다
    if (attempt.signal.aborted) return;
    if (answer === 'signedOut') throw new ApiError({ message: '로그인을 마치지 못했어요. 다시 시도해 주세요.', status: 401, code: 'UNAUTHENTICATED' });
    renewalRef.current = { me: next, restored };
    applyAnswer(answer);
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
      else if (now?.card === 'exit') show({ card: now.exitFrom ?? 'checkFailed', isBack: true });
      else if (now?.card === 'reload') show({ card: 'outdated', isBack: true });
      else if (now?.card === 'confirm') show({ card: 'other' });
      else if (now?.card === 'login' && now.isSwitched) show({ card: 'other', isWrongAgain: false });
      else if (now?.card === 'login') {
        settleSaves(false);
        show({ card: 'held', isCancelled: true, request: requestNow(now.request) });
      }
    },
    /** 비밀번호 없이 같은 회원인지만 다시 묻는다 (D-162) */
    recheck: () => {
      const card = guardRef.current?.card;
      if (card !== 'checkFailed' && card !== 'unsupported' && card !== 'outdated') return;
      show({ card: 'checking' });
      void check(() => authApi.csrf());
    },
    /** 확인하지 못한 화면에서 나가기 → 공개 소개 화면. 다른 회원을 로그아웃시키지 않는다 (D-162) */
    exit: () => {
      const now = guardRef.current;
      if (now?.hasDraft && (now.card === 'checkFailed' || now.card === 'unsupported')) show({ card: 'exit', exitFrom: now.card });
      else goTo(ABOUT_PATH);
    },
    /** 예전 화면: 사용자가 고를 때만 새로 연다 (D-158) */
    reload: () => (guardRef.current?.card === 'outdated' && guardRef.current.hasDraft ? show({ card: 'reload' }) : goTo(currentPath())),
    relogin: () => show({ card: 'login' }),
    askLeave: () => show({ card: 'leave' }),
    leave: () => goTo(loginPathFor(currentPath())),
    /** 쓰던 글이 없으면 묻지 않고 연다 */
    openThis: () => (guardRef.current?.card === 'other' && guardRef.current.hasDraft ? show({ card: 'confirm' }) : goTo(currentPath())),
  };

  // 탭으로 돌아오면(뒤로 가기로 되살아난 것 포함) 먼저 가리고 묻는다 (D-162).
  // window의 캡처 단계에서 받아, 같은 일을 듣고 자료를 다시 읽는 훅들보다 먼저 잠근다
  useEffect(() => {
    if (!isActive) return;
    const onReturn = () => {
      newsRef.current += 1;
      returnsRef.current += 1;
      // 이미 가려져 있으면 그 카드의 차례를 따른다. 확인 중이던 것은 askAccount가 다시 묻는다
      if (guardRef.current) {
        if (isForReturnRef.current && guardRef.current.card === 'checking') void check();
        isForReturnRef.current = false;
        return;
      }
      // 브라우저가 쓰던 화면을 그리기 전에 가린다
      flushSync(() => cover({ card: 'checking' }));
      void check();
    };
    const onVisibility = () => document.visibilityState === 'visible' && onReturn();
    const onPageShow = (event: PageTransitionEvent) => event.persisted && onReturn();
    window.addEventListener('visibilitychange', onVisibility, true);
    window.addEventListener('pageshow', onPageShow, true);
    return () => {
      window.removeEventListener('visibilitychange', onVisibility, true);
      window.removeEventListener('pageshow', onPageShow, true);
    };
  }, [check, cover, isActive]);

  // 다른 탭에서 로그인이 바뀌면 숨은 탭은 한 번 묻는다 (D-180).
  // 다른 회원이거나 로그인이 끝났으면 숨어 있는 동안 새로 열고, 쓰던 글이 있으면 가려만 두었다가 돌아왔을 때 계정을 확인한다
  useEffect(() => {
    if (!isActive) return;
    announceGoogleLogin();
    let signals = 0;
    /** 묻는 중이거나, 새로 여는 중이거나, 화면을 떠남 */
    let isBusy = false;
    const onSignal = async () => {
      signals += 1;
      if (isBusy || !isHidden() || (guardRef.current && hasWork())) return;
      isBusy = true;
      const returns = returnsRef.current;
      let seen: number;
      let answer: AccountAnswer;
      do {
        seen = signals;
        answer = await authApi.checkAccount();
      } while (seen !== signals);
      if (isStopped) return;
      isBusy = false;
      // 그사이 돌아왔으면 돌아왔을 때의 확인에 맡긴다
      if (returns !== returnsRef.current || !isHidden()) return;
      if (answer !== 'changed' && answer !== 'signedOut') return;
      if (!hasWork()) {
        isBusy = true;
        forgetGoogleLogin();
        goTo(currentPath());
      } else if (!guardRef.current) {
        isForReturnRef.current = true;
        cover({ card: 'checking', hasDraft: hasAnyDraft() });
      }
    };
    let isStopped = false;
    const stop = onLoginChange(() => void onSignal());
    return () => {
      isStopped = true;
      stop();
    };
  }, [cover, hasWork, isActive]);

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

  return { guard, signingIn, onUnauthenticated, onMismatch, actions };
}

export type GuardActions = ReturnType<typeof useAccountGuard>['actions'];
