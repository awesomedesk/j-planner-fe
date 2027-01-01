"use client";

import ThemeButton from '@components/button/ThemeButton';

import type { DiaryForm } from './hooks/useDiaryForm';

/** 진행 중에도 초점이 남게 disabled 대신 aria-disabled (D-166) */
const BUSY_CLASS = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50';

/** [저장] 글자: 다시 읽는 동안 '확인 중…', 보내는 동안 '저장 중…' */
export const saveLabel = ({ busy }: DiaryForm) => (busy?.action !== 'save' ? '저장' : busy.step === 'check' ? '확인 중…' : '저장 중…');

export function DiarySaveButton({ form }: { form: DiaryForm }) {
  return (
    <ThemeButton size="md" variant="primary" className={BUSY_CLASS} aria-disabled={form.busy !== null} onClick={(event) => void form.save(event.currentTarget)}>
      {saveLabel(form)}
    </ThemeButton>
  );
}

/** 저장된 일기가 있을 때만 */
export function DiaryDeleteButton({ form }: { form: DiaryForm }) {
  if (!form.saved) return null;
  return (
    <ThemeButton variant="danger" className={`px-0 ${BUSY_CLASS}`} aria-disabled={form.busy !== null} onClick={(event) => form.requestDelete(event.currentTarget)}>
      {form.busy?.action === 'delete' && form.busy.step === 'check' ? '확인 중…' : '삭제'}
    </ThemeButton>
  );
}

/** 확인 중·저장함·남김 안내. 빈 채로도 늘 그려 두어야 화면 읽기가 바뀐 글을 읽는다 */
export function DiaryStatus({ form, className = '' }: { form: DiaryForm; className?: string }) {
  return (
    <p role="status" className={`text-[13px] text-tp-muted ${className}`}>
      {form.status}
    </p>
  );
}
