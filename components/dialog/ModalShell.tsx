"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';

import { useFocusTrap } from '@utils/hooks/useFocusTrap';
import { useLatest } from '@utils/hooks/useLatest';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalShellProps {
  /** 확인만 묻는 창은 alertdialog */
  role?: 'dialog' | 'alertdialog';
  title: string;
  description?: ReactNode;
  /** Esc·바깥 누름 */
  onCancel: () => void;
  /** 처음 초점 (없으면 창 안 첫 칸·버튼) */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** 600px 이상에서 창의 최대 폭 */
  widthClassName?: string;
  children: ReactNode;
}

/**
 * 내 계정의 대화창 틀 (US-37, 06 SITE-09) — 본인 확인·해제/로그아웃/탈퇴 확인
 * - 모바일은 전체 폭, 600px 이상은 가운데 카드. 화면보다 길면 창 안에서 스크롤
 * - 초점 가두기: Tab·Shift+Tab이 창 안에서만 돈다. Esc는 [취소]와 같다
 * - 닫히면 창을 연 버튼으로 초점을 돌려준다
 */
export default function ModalShell({ role = 'dialog', title, description, onCancel, initialFocusRef, widthClassName = 'fold:max-w-[400px]', children }: ModalShellProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useLatest(onCancel);
  useFocusTrap(panelRef);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    (initialFocusRef?.current ?? focusables()[0])?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onCancelRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (opener?.isConnected) opener.focus();
    };
    // 창이 열려 있는 동안 한 번만 (처음 초점·연 버튼 기억)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center fold:items-center fold:p-4">
      <div className="absolute inset-0 bg-black/45" aria-hidden="true" onClick={onCancel} />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`relative flex max-h-full w-full flex-col gap-3 overflow-y-auto rounded-t-2xl white-area bg-white p-5 text-ink shadow-2xl fold:rounded-2xl fold:p-6 ${widthClassName}`}
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="text-sm text-tp-muted">
            {description}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
