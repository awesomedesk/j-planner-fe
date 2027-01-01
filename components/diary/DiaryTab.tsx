"use client";

import { useRef } from 'react';

import type { Diary, LocalDate } from '@/types/api';
import { useGuardWhileDirty } from '@components/dialog/LeaveGuard';
import { INPUT_CLASS } from '@components/form/formStyles';

import { formatDayTitle } from '@utils/date/dateUtils';

import { DiaryDeleteButton, DiarySaveButton, DiaryStatus } from './DiaryActions';
import DiaryConfirms from './DiaryConfirms';
import DiaryEditor from './DiaryEditor';
import { useDiaryEntry } from './hooks/useDiaryEntry';
import { useDiaryForm } from './hooks/useDiaryForm';

/**
 * DiaryTab - 모바일 일간 '일기' 탭 본문 (US-24, MO-11 · D-049)
 * 날짜 이동은 머리 줄 < >·'오늘'(AppShell). 탭 안에서 바로 쓰고 [저장] → 머문 채 '저장했어요.'
 * 바뀐 내용이 있는데 날짜·보기·탭을 바꾸면 '작성을 취소할까요?' (LeaveGuard, D-037)
 */
export default function DiaryTab({ date }: { date: LocalDate }) {
  const { diary, isLoaded } = useDiaryEntry(date);
  return (
    <section aria-label={`${formatDayTitle(date)} 일기`} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-pb-24 p-3 pb-24">
      {isLoaded ? (
        <LoadedDiaryTab key={date} date={date} diary={diary} />
      ) : (
        <textarea aria-label="일기 내용" disabled rows={8} className={`${INPUT_CLASS} min-h-40`} />
      )}
    </section>
  );
}

function LoadedDiaryTab({ date, diary }: { date: LocalDate; diary: Diary | null }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const form = useDiaryForm(date, diary, { contentRef: textareaRef });
  useGuardWhileDirty(form.isDirty);

  return (
    <>
      <DiaryEditor date={date} form={form} isLoading={false} textareaRef={textareaRef} headingAs="h2" />
      <div className="flex items-center justify-between gap-2">
        <div>
          <DiaryDeleteButton form={form} />
        </div>
        <DiarySaveButton form={form} />
      </div>
      <DiaryStatus form={form} className="text-right" />
      <DiaryConfirms form={form} />
    </>
  );
}
