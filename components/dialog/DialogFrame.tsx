"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import Icon from '@components/icons/LineIcon';
import { currentFocusSpot, returnFocus } from '@utils/dom/returnFocus';
import { useFocusTrap } from '@utils/hooks/useFocusTrap';

import DiscardConfirm from './DiscardConfirm';

interface DialogFrameProps {
  title: string;
  /** 실제로 닫는다 (확인이 끝난 뒤 불림) */
  onClose: () => void;
  /** 입력하거나 바꾼 것이 있으면 true → 닫기 전에 "작성을 취소할까요?" (D-037) */
  isDirty?: boolean;
  children: ReactNode;
  /** 아래 버튼 줄 (600px 이상에서만 보임) */
  footer?: ReactNode;
  /** 모바일(600px 미만) 머리 오른쪽 버튼. 예: 저장 (MO-08) */
  mobileHeaderAction?: ReactNode;
  /** 600px 이상에서 창 폭 (기본 552px, 화면기획서 OV 창) */
  widthClassName?: string;
}

/** 창 안의 '취소'·'닫기' 버튼이 부르는 닫기 요청 (바뀐 것이 있으면 확인부터) */
const DialogCloseContext = createContext<() => void>(() => undefined);
export const useDialogRequestClose = () => useContext(DialogCloseContext);

/** 쓰던 칸으로 초점을 돌린다 — 창 안에서 띄운 다른 확인에서 '계속 작성'했을 때 (메모 바꾸기) */
const DialogResumeContext = createContext<() => void>(() => undefined);
export const useDialogResumeEditing = () => useContext(DialogResumeContext);

/**
 * DialogFrame - 입력·관리 창의 공통 틀 (D-017, D-037)
 * - 600px 이상: 화면 가운데 창 + 어두운 바깥. 바깥을 누르면 닫힘
 * - 600px 미만: 전체 화면, 머리 왼쪽 '뒤로'
 * - 바깥·Esc·닫기·뒤로·취소 모두 같은 닫기 요청. 바뀐 것이 있으면 확인 창을 먼저 띄운다
 * - 초점 (US-44, #504·#509): 열리면 제목으로(첫 칸에 초점을 주는 창은 그 창이 이어서 옮긴다 — 그 밖의 창은 휴대폰 키보드가 뜨지 않게 제목),
 *   Tab은 창 안에서만, '계속 작성'은 쓰던 칸으로, 닫히면 연 자리로(없어졌으면 가까운 자리, utils/dom/returnFocus)
 */
export default function DialogFrame({
  title,
  onClose,
  isDirty = false,
  children,
  footer,
  mobileHeaderAction,
  widthClassName = 'fold:w-[552px]',
}: DialogFrameProps) {
  const titleId = useId();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  /** 마지막으로 값을 바꾼 칸 */
  const lastEditedRef = useRef<HTMLElement | null>(null);
  /** '계속 작성'하면 돌아갈 칸 */
  const resumeRef = useRef<HTMLElement | null>(null);

  const requestClose = useCallback(() => {
    if (!isDirty) {
      onClose();
      return;
    }
    // 칸에서 Esc를 눌렀으면 그 칸, 닫기·뒤로·취소·바깥을 눌렀으면 마지막으로 고친 칸
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    resumeRef.current = active && bodyRef.current?.contains(active) ? active : (lastEditedRef.current ?? active);
    setIsConfirmOpen(true);
  }, [isDirty, onClose]);

  const keepEditing = useCallback(() => {
    setIsConfirmOpen(false);
    resumeRef.current?.focus();
  }, []);

  const resumeEditing = useCallback(() => lastEditedRef.current?.focus(), []);

  useFocusTrap(frameRef);
  useEffect(() => {
    const opener = currentFocusSpot();
    titleRef.current?.focus();
    // 초점이 있던 버튼이 창 안에서 사라지면(삭제 확인의 [취소] 등) 초점이 문서 처음으로 가지 않게 제목으로
    const observer = new MutationObserver(() => {
      if (document.activeElement === null || document.activeElement === document.body) titleRef.current?.focus();
    });
    if (frameRef.current) observer.observe(frameRef.current, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      returnFocus(opener);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isConfirmOpen) keepEditing();
      else requestClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isConfirmOpen, keepEditing, requestClose]);

  return (
    <DialogCloseContext.Provider value={requestClose}>
    <DialogResumeContext.Provider value={resumeEditing}>
      <div
        ref={frameRef}
        onInputCapture={(event) => {
          lastEditedRef.current = event.target as HTMLElement;
        }}
        className="fixed inset-0 z-50 flex fold:items-center fold:justify-center fold:p-6"
      >
        <div data-testid="dialog-backdrop" className="absolute inset-0 hidden bg-black/45 fold:block" aria-hidden="true" onClick={requestClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className={`relative flex h-full w-full flex-col overflow-hidden bg-tp-bg text-tp-text fold:h-auto fold:max-h-full fold:rounded-2xl fold:shadow-2xl ${widthClassName}`}
        >
          <div className="flex h-[52px] shrink-0 items-center justify-between gap-1 bg-tp-primary px-2 text-tp-on-primary fold:h-auto fold:px-5 fold:py-4">
            <button type="button" onClick={requestClose} aria-label="뒤로" className="inline-flex h-11 w-11 items-center justify-center fold:hidden">
              <Icon name="chevronLeft" />
            </button>
            <h2 ref={titleRef} id={titleId} tabIndex={-1} className="text-[17px] font-bold outline-none">
              {title}
            </h2>
            <div className="flex min-w-11 justify-end fold:hidden">{mobileHeaderAction}</div>
            <button type="button" onClick={requestClose} aria-label="닫기" className="hidden h-8 w-8 items-center justify-center fold:inline-flex">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3 fold:px-5 fold:py-5">{children}</div>
          {footer && (
            <div className="hidden shrink-0 items-center justify-between gap-3 border-t border-tp-line px-5 py-3.5 fold:flex">{footer}</div>
          )}
        </div>

        {isConfirmOpen && <DiscardConfirm onKeepEditing={keepEditing} onDiscard={onClose} />}
      </div>
    </DialogResumeContext.Provider>
    </DialogCloseContext.Provider>
  );
}
