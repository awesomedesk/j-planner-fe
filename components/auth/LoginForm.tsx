"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import type { Me } from '@/types/api';
import ThemeButton from '@components/button/ThemeButton';
import { INPUT_CLASS } from '@components/form/formStyles';
import { authApi, isApiError, toErrorMessage } from '@utils/api';

interface LoginFormProps {
  /** 처음 채울 이메일 (다시 로그인 창은 지금 계정, D-072) */
  initialEmail?: string;
  /** 로그인 성공 (내 정보, 휴면에서 복원됐는지 — US-38). 여기서 던진 오류도 오류 한 줄로 보인다 */
  onSignedIn: (me: Me, restored: boolean) => void | Promise<void>;
  /** 이메일 칸이 바뀔 때 ('비밀번호 찾기'로 넘길 이메일, D-079) */
  onEmailChange?: (email: string) => void;
  /** 열 때 초점을 둘 칸. 주면 실패했을 때도 비밀번호 칸으로 초점을 옮긴다 (로그인 만료 보호 화면, v1.13) */
  initialFocus?: 'email' | 'password';
  /** 폼 밖에서 난 오류(구글). 비밀번호 아래 같은 한 줄에 보인다 */
  otherError?: string | null;
  /** [로그인]을 보낼 때 (바깥 오류 지우기) */
  onSubmitStart?: () => void;
  /** 로그인을 한 번에 하나만 보내게 감싼다 (로그인 만료 보호 화면, #542) */
  runSignIn?: (send: () => Promise<void>) => Promise<void>;
  /** 폼 밖에서 다른 로그인이 진행 중 → [로그인] 잠금 */
  isBusy?: boolean;
  /** 잠근 까닭 한 줄 */
  busyText?: string | null;
}

/**
 * LoginForm - 이메일·비밀번호·오류 한 줄·[로그인] (US-34, D-072)
 * 로그인 화면(/login)과 작성 중 '다시 로그인' 창이 같이 쓴다.
 * - 실패 문구는 BE가 준 한 줄, 늦추기(429)면 'n초 뒤에 다시 시도할 수 있어요' + [로그인] 잠금(Retry-After)
 * - 보내는 중 잠금(두 번 눌러도 요청 한 번)
 */
export default function LoginForm({ initialEmail = '', onSignedIn, onEmailChange, initialFocus, otherError = null, onSubmitStart, runSignIn = (send) => send(), isBusy = false, busyText = null }: LoginFormProps) {
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sending, setSending] = useState(false);
  const [ownError, setError] = useState<string | null>(null);
  const error = otherError ?? ownError;
  /** 늦추기(429) 남은 초. 0이면 다시 시도할 수 있음 */
  const [waitSeconds, setWaitSeconds] = useState(0);
  const sendingRef = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialFocus) (initialFocus === 'email' ? emailRef : passwordRef).current?.focus();
  }, [initialFocus]);
  useEffect(() => {
    if (initialFocus && otherError) passwordRef.current?.focus();
  }, [initialFocus, otherError]);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const locked = sending || isBusy || waitSeconds > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sendingRef.current || isBusy || waitSeconds > 0) return;
    await runSignIn(send);
  };

  const send = async () => {
    sendingRef.current = true;
    setSending(true);
    setError(null);
    onSubmitStart?.();
    try {
      const { restored, ...me } = await authApi.login({ email, password });
      await onSignedIn(me, restored === true);
    } catch (e) {
      setError(toErrorMessage(e));
      if (initialFocus) passwordRef.current?.focus();
      if (isApiError(e) && e.status === 429 && e.retryAfterSeconds) setWaitSeconds(e.retryAfterSeconds);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
      <div className="flex flex-col gap-1">
        <label htmlFor={emailId} className="text-[13px] font-medium">
          이메일
        </label>
        <input
          ref={emailRef}
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            onEmailChange?.(e.target.value);
          }}
          aria-describedby={error ? errorId : undefined}
          className={INPUT_CLASS}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={passwordId} className="text-[13px] font-medium">
          비밀번호
        </label>
        <div className="relative">
          <input
            ref={passwordRef}
            id={passwordId}
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={error ? errorId : undefined}
            className={`${INPUT_CLASS} pr-14`}
          />
          <button
            type="button"
            aria-pressed={showPassword}
            aria-label="비밀번호 보기"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute inset-y-0 right-2 my-auto h-7 rounded px-2 text-xs text-tp-muted"
          >
            {showPassword ? '숨기기' : '보기'}
          </button>
        </div>
      </div>

      {/* 오류 한 줄 자리 (D-072) — 자리를 비워 두어 문구가 생겨도 카드가 덜 흔들리게 */}
      <div className="min-h-5 text-[13px] text-tp-danger">
        {error && (
          <p id={errorId} role="alert">
            {error}
            {!otherError && waitSeconds > 0 && <span className="block">{waitSeconds}초 뒤에 다시 시도할 수 있어요</span>}
          </p>
        )}
        {busyText && (
          <p role="status" className="text-tp-muted">
            {busyText}
          </p>
        )}
      </div>

      <ThemeButton type="submit" variant="primary" size="md" disabled={locked} className="w-full justify-center disabled:opacity-60">
        로그인
      </ThemeButton>
    </form>
  );
}
