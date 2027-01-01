"use client";

import { useEffect, useRef } from 'react';

import type { Diary, LocalDate } from '@/types/api';
import ThemeButton from '@components/button/ThemeButton';
import DialogFrame, { useDialogRequestClose } from '@components/dialog/DialogFrame';
import { INPUT_CLASS } from '@components/form/formStyles';

import { formatDayTitle } from '@utils/date/dateUtils';

import { DiaryDeleteButton, DiarySaveButton, DiaryStatus, saveLabel } from './DiaryActions';
import DiaryConfirms from './DiaryConfirms';
import DiaryEditor from './DiaryEditor';
import { useDiaryEntry } from './hooks/useDiaryEntry';
import { useDiaryForm, type DiaryForm } from './hooks/useDiaryForm';

interface DiaryDialogProps {
  /** 연 날짜에 고정 (06: PC 창은 연 날짜) */
  date: LocalDate;
  onClose: () => void;
  onSaved?: (diary: Diary) => void;
  onDeleted?: () => void;
}

/**
 * DiaryDialog - PC·태블릿 일기 창 (US-24, OV-05)
 * 사이드바 일기 섹션·월간 펜 아이콘에서 연다. 머리 = 날짜, 본문 = 내용 + 이날 완료한 Todo, 아래 [삭제] | [취소] [저장]
 * 404는 빈 일기. 저장하면 닫고 연 버튼으로 초점. 바뀐 내용이 있으면 닫기 전에 작성 취소 확인 (D-037)
 */
export default function DiaryDialog({ date, onClose, onSaved, onDeleted }: DiaryDialogProps) {
  const { diary, isLoaded } = useDiaryEntry(date);

  const title = `${formatDayTitle(date)} 일기`;
  if (!isLoaded) {
    return (
      <DialogFrame title={title} onClose={onClose}>
        <textarea aria-label="일기 내용" disabled rows={8} className={`${INPUT_CLASS} min-h-40`} />
      </DialogFrame>
    );
  }
  return <LoadedDiaryDialog title={title} date={date} diary={diary} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />;
}

interface LoadedProps extends DiaryDialogProps {
  title: string;
  diary: Diary | null;
}

function LoadedDiaryDialog({ title, date, diary, onClose, onSaved, onDeleted }: LoadedProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const form = useDiaryForm(date, diary, { contentRef: textareaRef, onSaved, onDeleted });

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  return (
    <DialogFrame
      title={title}
      onClose={onClose}
      isDirty={form.isDirty}
      mobileHeaderAction={
        <button
          type="button"
          onClick={(event) => void form.save(event.currentTarget)}
          aria-disabled={form.busy !== null}
          className="h-11 min-w-11 shrink-0 whitespace-nowrap px-2 text-[15px] font-bold aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          {saveLabel(form)}
        </button>
      }
      footer={<DiaryFooter form={form} />}
    >
      <DiaryEditor date={date} form={form} isLoading={false} textareaRef={textareaRef} />
      <DiaryStatus form={form} className="empty:-mt-4" />
      <DiaryConfirms form={form} />
    </DialogFrame>
  );
}

function DiaryFooter({ form }: { form: DiaryForm }) {
  const requestClose = useDialogRequestClose();
  return (
    <>
      <div className="flex items-center gap-3">
        <DiaryDeleteButton form={form} />
      </div>
      <div className="flex gap-2">
        <ThemeButton size="md" onClick={requestClose}>
          취소
        </ThemeButton>
        <DiarySaveButton form={form} />
      </div>
    </>
  );
}
