"use client";

import type { ReactNode } from 'react';

import type { LocalDate } from '@/types/api';
import { useAppDispatch } from '@/app/hooks';
import { setCategoryFilter } from '@store/slices/calendarSlice';
import { formatDayTitle } from '@utils/date/dateUtils';
import { focusMain } from '@utils/dom/returnFocus';

/** 빈 날·실패 안내 아래 버튼 모양 */
export const DAY_ACTION_CLASS = 'min-h-9 rounded-lg bg-tp-primary px-3 text-[13px] font-semibold text-tp-on-primary';

interface EmptyDayProps {
  date: LocalDate;
  /** 빈 날 안내 문장 */
  message: ReactNode;
  /** 카테고리 필터를 고른 상태면 추가보다 필터 해제를 먼저 안내한다 (#543) */
  isFiltered?: boolean;
  /** [일정 추가] → 그 날짜로 일정 추가 창. 없으면 안내만 */
  onAdd?: (date: LocalDate) => void;
  /** 화면 읽기에 바로 알린다 (목록 하나만 있는 화면) */
  isLive?: boolean;
  /** 문장과 버튼을 한 줄에 (모바일 목록). 한 줄에 들어가지 않으면 줄을 바꾼다 (D-168) */
  isInline?: boolean;
  className?: string;
}

/** 누른 버튼이 곧 없어질 때: 초점을 그날 머리의 버튼에, 없으면 본문에 둔다 */
export const focusDayHead = (button: HTMLElement) => {
  const head = button.closest('section, aside')?.querySelector('button');
  if (head && head !== button) head.focus();
  else focusMain();
};

/** EmptyDay - 빈 날 안내 + [일정 추가] 또는 [필터 해제] (날짜 시트·패널 MO-17, PC 일간 목록·모바일 목록 #543, 모바일 Todo 탭 D-168) */
export default function EmptyDay({ date, message, isFiltered = false, onAdd, isLive = false, isInline = false, className = '' }: EmptyDayProps) {
  const dispatch = useAppDispatch();
  return (
    <div className={`flex ${isInline ? 'flex-wrap items-center gap-x-3 gap-y-1' : 'flex-col items-start gap-2'} ${className}`}>
      <p role={isLive ? 'status' : undefined} className="text-[13px] text-tp-muted">
        {isFiltered ? '고른 카테고리에는 일정이 없어요' : message}
      </p>
      {isFiltered ? (
        <button
          type="button"
          onClick={(event) => {
            focusDayHead(event.currentTarget);
            dispatch(setCategoryFilter(null));
          }}
          className={DAY_ACTION_CLASS}
        >
          필터 해제
        </button>
      ) : (
        onAdd && (
          <button type="button" aria-label={`${formatDayTitle(date)} 일정 추가`} onClick={() => onAdd(date)} className={DAY_ACTION_CLASS}>
            일정 추가
          </button>
        )
      )}
    </div>
  );
}
