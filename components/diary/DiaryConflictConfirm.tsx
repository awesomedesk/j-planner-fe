"use client";

import { useId, useLayoutEffect, useRef, useState, type Ref } from 'react';

import ThemeButton from '@components/button/ThemeButton';
import ModalShell from '@components/dialog/ModalShell';

import type { DiaryAction } from './hooks/useDiaryForm';
import type { DiaryConflict, DiaryConflictReason } from './utils/diaryRecheck';

const TITLE: Record<DiaryConflictReason, string> = {
  changed: '다른 곳에서 이날 일기를 고쳤어요',
  deleted: '다른 곳에서 이날 일기를 지웠어요',
  written: '다른 곳에서 이날 일기를 썼어요',
};
const BUTTON_CLASS = 'min-h-11 justify-center';

interface DiaryConflictConfirmProps {
  conflict: DiaryConflict & { action: DiaryAction };
  /** 지금 화면의 글 */
  mine: string;
  /** '내 글로 저장'·'새로 저장'·'그래도 지우기' */
  onOverwrite: () => void;
  onKeepSaved: () => void;
  onCancel: () => void;
}

/**
 * DiaryConflictConfirm - 저장·삭제 직전에 다른 곳에서 바뀐 일기를 묻는 창 (US-24, D-166 · 규칙 v1.15 A안)
 * - 고쳐짐·새로 씀: [저장된 글 보기] → 같은 창에 두 글을 위아래로. 어느 글이 사라지는지 고르기 전에 알린다
 * - 지워짐: [새로 저장]·[취소] (첫 초점 취소)
 * - 600px 미만은 버튼을 세로로 쌓는다. Esc·바깥은 취소이고 초점은 누른 [저장]·[삭제]로
 */
export default function DiaryConflictConfirm({ conflict, mine, onOverwrite, onKeepSaved, onCancel }: DiaryConflictConfirmProps) {
  const [isViewing, setIsViewing] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const savedRef = useRef<HTMLParagraphElement>(null);
  const isDeleting = conflict.action === 'delete';
  const isGone = conflict.saved === null;

  // [저장된 글 보기]가 없어지는 그 순간에 옮긴다 (늦으면 일기 창이 초점을 제목으로 가져간다)
  useLayoutEffect(() => {
    if (isViewing) savedRef.current?.focus();
  }, [isViewing]);

  const description = isGone
    ? '새로 저장하면 지금 쓴 글로 다시 만들어요.'
    : isViewing
      ? isDeleting
        ? '지우면 두 글 모두 남지 않아요.'
        : '고르지 않은 글은 사라져요.'
      : isDeleting
        ? '아직 지우지 않았어요. 그래도 지우면 다른 곳에서 쓴 글도 사라져요.'
        : '아직 저장하지 않았어요. 내 글로 저장하면 다른 곳에서 쓴 글은 사라져요.';

  return (
    <ModalShell
      role="alertdialog"
      title={TITLE[conflict.reason]}
      description={description}
      onCancel={onCancel}
      initialFocusRef={isGone ? cancelRef : undefined}
      widthClassName="fold:max-w-[500px]"
    >
      {isViewing && conflict.saved && (
        <>
          <DiaryText title="저장된 글" text={conflict.saved.content} textRef={savedRef} />
          <DiaryText title={isDeleting ? '지우려던 화면의 글' : '내가 쓴 글'} text={mine} />
        </>
      )}
      <div className="mt-1 flex flex-col gap-2 fold:flex-row fold:flex-wrap fold:justify-end">
        {!isGone && !isViewing && (
          <ThemeButton size="md" variant="primary" className={BUTTON_CLASS} onClick={() => setIsViewing(true)}>
            저장된 글 보기
          </ThemeButton>
        )}
        {isDeleting ? (
          <ThemeButton size="md" variant="danger" className={BUTTON_CLASS} onClick={onOverwrite}>
            그래도 지우기
          </ThemeButton>
        ) : (
          <ThemeButton size="md" variant={isGone || isViewing ? 'primary' : 'secondary'} className={BUTTON_CLASS} onClick={onOverwrite}>
            {isGone ? '새로 저장' : '내 글로 저장'}
          </ThemeButton>
        )}
        {isViewing && (
          <ThemeButton size="md" variant={isDeleting ? 'primary' : 'secondary'} className={BUTTON_CLASS} onClick={onKeepSaved}>
            저장된 글 남기기
          </ThemeButton>
        )}
        <ThemeButton ref={cancelRef} size="md" className={BUTTON_CLASS} onClick={onCancel}>
          취소
        </ThemeButton>
      </div>
    </ModalShell>
  );
}

/** 글 한 편. 길면 안에서 스크롤하므로 키보드로도 닿게 tabIndex=0 */
function DiaryText({ title, text, textRef }: { title: string; text: string; textRef?: Ref<HTMLParagraphElement> }) {
  const titleId = useId();
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <h3 id={titleId} className="text-[13px] font-bold">
        {title}
      </h3>
      <p
        ref={textRef}
        role="region"
        aria-labelledby={titleId}
        tabIndex={0}
        className="max-h-[22dvh] overflow-y-auto whitespace-pre-wrap rounded-[9px] border border-tp-line bg-tp-panel p-2.5 text-sm leading-relaxed text-tp-text outline-none [overflow-wrap:anywhere] focus:ring-2 focus:ring-inset focus:ring-tp-field-focus"
      >
        {text}
      </p>
    </div>
  );
}
