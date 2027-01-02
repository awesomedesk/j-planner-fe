"use client";

import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from 'react';

import ThemeButton from '@components/button/ThemeButton';

import { OrDivider } from '../common/AuthFrame';
import GoogleButton from '../common/GoogleButton';
import LoginForm from '../LoginForm';
import { GUARD_TEXT, guardDescription, guardTitle, isDiscardCard, type Guard, type SigningIn } from './guardState';
import type { GuardActions } from './useAccountGuard';
import { useGoogleRelogin } from './useGoogleRelogin';

interface AccountGuardProps {
  guard: Guard;
  actions: GuardActions;
  /** 쓰던 계정 이메일. 일반 만료에서만 채운다 (계정이 바뀐 뒤에는 보이지 않게, D-157) */
  email: string;
  /** 진행 중인 로그인. cancelled = 취소했지만 아직 응답을 기다림 */
  signingIn: SigningIn;
  rootRef: RefObject<HTMLDivElement | null>;
}

const BUTTON = 'min-h-11 w-full justify-center';

/**
 * AccountGuard - 로그인 만료 보호 화면 (US-34, D-156~159, 시안 account-guard A안 · v1.13, #542)
 * 앱 화면은 RequireLogin이 숨기고, 이 화면만 보인다. 카드 하나의 내용을 상태마다 새로 그린다 (화면 읽기가 새 제목을 읽게).
 */
export default function AccountGuard({ guard, actions, email, signingIn, rootRef }: AccountGuardProps) {
  // 가려진 화면의 '바깥 누르면 닫기'(document에서 듣는다)에 전해지지 않게
  useEffect(() => {
    const root = rootRef.current;
    const stop = (event: Event) => event.stopPropagation();
    root?.addEventListener('pointerdown', stop);
    return () => root?.removeEventListener('pointerdown', stop);
  }, [rootRef]);

  return (
    <div ref={rootRef} className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-tp-bg text-tp-text">
      <header className="flex h-[52px] shrink-0 items-center bg-tp-primary px-3.5 text-[17px] font-bold text-tp-on-primary tablet:h-[60px] tablet:px-[18px] tablet:text-[19px]">
        J&apos;s Planner
      </header>
      <main className="flex flex-1 items-center justify-center p-2 min-[360px]:p-4">
        <GuardCardView key={`${guard.card}-${guard.isSwitched}`} guard={guard} actions={actions} email={email} signingIn={signingIn} />
      </main>
    </div>
  );
}

function GuardCardView({ guard, actions, email, signingIn }: Omit<AccountGuardProps, 'rootRef'>) {
  const titleId = useId();
  const descriptionId = useId();
  const { card } = guard;
  const isDiscard = isDiscardCard(card);
  return (
    <section
      role={isDiscard ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="flex w-full max-w-[360px] flex-col gap-3 break-keep rounded-2xl white-area bg-white p-4 text-ink [overflow-wrap:anywhere] shadow-2xl min-[360px]:p-6"
    >
      <h1 id={titleId} className="text-lg font-bold leading-snug">
        {guardTitle(guard)}
      </h1>
      <p id={descriptionId} className="text-sm text-tp-muted">
        {guardDescription(guard)}
      </p>
      {card === 'login' && <LoginCard guard={guard} actions={actions} email={email} signingIn={signingIn} />}
      {card === 'held' && (
        <Choices
          first={{ label: GUARD_TEXT.relogin, onClick: actions.relogin }}
          second={
            guard.hasDraft
              ? { label: GUARD_TEXT.leave, onClick: actions.askLeave }
              : { label: GUARD_TEXT.toLogin, onClick: actions.leave }
          }
        />
      )}
      {card === 'other' && (
        <>
          {guard.isWrongAgain && (
            <p role="alert" className="text-[13px] text-tp-danger">
              {GUARD_TEXT.wrongAgain}
            </p>
          )}
          <Choices
            first={{ label: GUARD_TEXT.reloginOriginal, onClick: actions.relogin }}
            second={{ label: GUARD_TEXT.openThis, onClick: actions.openThis }}
          />
        </>
      )}
      {card === 'checking' && <CheckingButton />}
      {(card === 'checkFailed' || card === 'unsupported') && (
        <Choices
          first={{ label: GUARD_TEXT.recheck, onClick: actions.recheck }}
          second={{ label: guard.hasDraft ? GUARD_TEXT.leave : GUARD_TEXT.exit, onClick: actions.exit }}
          startsAtSecond={guard.isBack}
        />
      )}
      {card === 'outdated' && (
        <Choices
          first={{ label: GUARD_TEXT.recheck, onClick: actions.recheck }}
          second={{ label: GUARD_TEXT.reload, onClick: actions.reload }}
          startsAtSecond={guard.isBack}
        />
      )}
      {isDiscard && (
        <Choices
          isDiscard
          first={{ label: GUARD_TEXT.cancel, onClick: actions.cancel }}
          second={
            {
              leave: { label: GUARD_TEXT.discardAndLeave, onClick: actions.leave },
              exit: { label: GUARD_TEXT.discardAndLeave, onClick: actions.exit },
              confirm: { label: GUARD_TEXT.discardAndOpen, onClick: actions.openThis },
              reload: { label: GUARD_TEXT.discardAndReload, onClick: actions.reload },
            }[card]
          }
        />
      )}
    </section>
  );
}

function LoginCard({ guard, actions, email, signingIn }: Omit<AccountGuardProps, 'rootRef'>) {
  const google = useGoogleRelogin(actions);
  return (
    <div className="flex flex-col gap-3 [&_button]:min-h-11 [&_button]:min-w-11 [&_input]:min-h-11 [&_input]:text-base">
      <GoogleButton onClick={google.start} disabled={signingIn !== null}>
        {GUARD_TEXT.google}
      </GoogleButton>
      <OrDivider />
      <LoginForm
        initialEmail={guard.isSwitched ? '' : email}
        initialFocus={guard.isSwitched ? 'email' : 'password'}
        otherError={google.error}
        onSubmitStart={google.clearError}
        onSignedIn={actions.onSignedIn}
        runSignIn={actions.runSignIn}
        isBusy={signingIn !== null}
        busyText={signingIn === 'cancelled' ? GUARD_TEXT.finishing : null}
      />
      <button type="button" onClick={actions.cancel} className="w-full rounded px-3 text-sm font-semibold text-tp-muted">
        {GUARD_TEXT.cancel}
      </button>
    </div>
  );
}

/** 확인하는 동안 초점을 잡아 두는 버튼. 눌러도 아무 일이 없다 (D-162) */
function CheckingButton() {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => ref.current?.focus(), []);
  return (
    <ThemeButton ref={ref} size="md" variant="primary" aria-disabled="true" className={`${BUTTON} opacity-60`}>
      {GUARD_TEXT.checking}
    </ThemeButton>
  );
}

interface Choice {
  label: string;
  onClick: () => void;
}

/** 버튼 둘. 첫 버튼에 초점(startsAtSecond면 둘째). 버리기 확인은 둘째가 빨간 버튼 */
function Choices({ first, second, isDiscard = false, startsAtSecond = false }: { first: Choice; second: Choice; isDiscard?: boolean; startsAtSecond?: boolean }) {
  const firstRef = useRef<HTMLButtonElement>(null);
  const secondRef = useRef<HTMLButtonElement>(null);
  useEffect(() => (startsAtSecond ? secondRef : firstRef).current?.focus(), [startsAtSecond]);
  return (
    <>
      <ThemeButton ref={firstRef} size="md" variant={isDiscard ? 'secondary' : 'primary'} onClick={first.onClick} className={BUTTON}>
        {first.label}
      </ThemeButton>
      {isDiscard ? (
        <button type="button" onClick={second.onClick} className={`${BUTTON} rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white`}>
          {second.label}
        </button>
      ) : (
        <ThemeButton ref={secondRef} size="md" onClick={second.onClick} className={BUTTON}>
          {second.label}
        </ThemeButton>
      )}
    </>
  );
}
