"use client";

import { useEffect, useRef } from 'react';

import type { Category, Id, LocalDate, Schedule } from '@/types/api';
import Icon from '@components/icons/LineIcon';

import { listTimeLabel, schedulesOn, stripeColorOf } from '../utils/calendarUtils';
import { useClockText, useTimetableDisplay } from '@utils/hooks/useTimeFormat';
import { formatDayTitle } from '@utils/date/dateUtils';
import { safeHttpUrl } from '@utils/url/safeHttpUrl';

interface DayScheduleListProps {
  date: LocalDate;
  schedules: Schedule[];
  categoriesById: Map<Id, Category>;
  onOpen: (schedule: Schedule) => void;
  /** 빈 날에 보이는 [일정 추가] → 그 날짜로 일정 추가 창 (US-30 MO-17, #427 ①). 없으면 안내만 */
  onAdd?: (date: LocalDate) => void;
}

/**
 * DayScheduleList - 그날 일정 목록 (모바일 날짜 시트 MO-01 ③, 폴드 오른쪽 패널 FOLD-01)
 * 띠(카테고리 색) · 시각 · 제목. 누르면 일정 수정 창, URL이 있으면 링크 아이콘.
 * 모바일·폴드(768px 미만) 12시간은 '오후 12:30'이 한 줄에 들어가게 시각 칸을 넓히고, 확대 등으로 제목 자리가 모자라면 제목을 아랫줄로 (#443)
 * 빈 날: '이날 일정이 없어요' + [일정 추가] (MO-17). 거기서 저장해 버튼이 사라지면 새 일정 항목에 초점 (#443)
 */
export default function DayScheduleList({ date, schedules, categoriesById, onOpen, onAdd }: DayScheduleListProps) {
  const clock = useClockText();
  const is12H = useTimetableDisplay().timeFormat === '12H';
  const items = schedulesOn(schedules, date);
  const isEmpty = items.length === 0;
  const listRef = useRef<HTMLUListElement>(null);
  /** [일정 추가]를 누른 날짜 */
  const addPressedOn = useRef<LocalDate | null>(null);

  // 일정 창은 닫히며 [일정 추가]에 초점을 돌려주지만, 목록을 다시 받으면 그 버튼이 없어져 초점이 문서 처음으로 간다
  useEffect(() => {
    if (isEmpty) return;
    const cameFromAdd = addPressedOn.current === date;
    addPressedOn.current = null;
    if (cameFromAdd && document.activeElement === document.body) listRef.current?.querySelector('button')?.focus();
  }, [isEmpty, date]);

  if (isEmpty) {
    return (
      <div className="flex flex-col items-start gap-2 py-2">
        <p className="text-[13px] text-tp-muted">이날 일정이 없어요</p>
        {onAdd && (
          <button
            type="button"
            aria-label={`${formatDayTitle(date)} 일정 추가`}
            onClick={() => {
              addPressedOn.current = date;
              onAdd(date);
            }}
            className="min-h-9 rounded-lg bg-tp-primary px-3 text-[13px] font-semibold text-tp-on-primary"
          >
            일정 추가
          </button>
        )}
      </div>
    );
  }

  return (
    <ul ref={listRef} className="flex flex-col" aria-label="일정 목록">
      {items.map((schedule) => {
        const category = categoriesById.get(schedule.categoryId) ?? null;
        const linkUrl = safeHttpUrl(schedule.url);
        return (
          <li key={schedule.id} className="flex items-center gap-2">
            <button type="button" onClick={() => onOpen(schedule)} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left text-[13px] max-tablet:flex-wrap max-tablet:gap-y-0 max-tablet:py-1">
              <span
                className="h-[18px] w-1 shrink-0 rounded-sm"
                style={{ backgroundColor: stripeColorOf(category) }}
                aria-hidden="true"
              />
              <span className={`w-10 shrink-0 text-tp-muted ${is12H ? 'max-tablet:w-auto max-tablet:min-w-[5em] max-tablet:whitespace-nowrap' : ''}`}>{clock(listTimeLabel(schedule, date))}</span>
              <span className={`min-w-0 flex-1 truncate font-semibold ${is12H ? 'max-tablet:basis-[7em]' : 'max-tablet:basis-[5em]'}`}>{schedule.title}</span>
            </button>
            {linkUrl && (
              <a
                href={linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${schedule.title} 링크 열기`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-tp-primary"
              >
                <Icon name="link" size={15} />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
