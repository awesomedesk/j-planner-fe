"use client";

import { useMemo } from 'react';

import type { LocalDate, Schedule } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import Icon from '@components/icons/LineIcon';
import { refreshSchedules, selectSchedules } from '@store/slices/scheduleSlice';
import { refreshTodos, selectScheduledTodos } from '@store/slices/todoSlice';
import { todayInSeoul } from '@utils/date/dateUtils';
import { useNow } from '@utils/hooks/useNow';

import { dayAgendaItems } from '../utils/dayAgendaUtils';
import { useDayItemsStatus } from '../hooks/useDayItemsStatus';
import { useFocusAddedItem } from '../hooks/useFocusAddedItem';
import AgendaRows from './AgendaRows';
import DayLoadFailed from './DayLoadFailed';
import EmptyDay from './EmptyDay';

interface DayAgendaListProps {
  date: LocalDate;
  onOpenSchedule: (schedule: Schedule) => void;
  /** 빈 날의 [일정 추가] → 그 날짜로 일정 추가 창 (D-168) */
  onAddSchedule?: (date: LocalDate) => void;
}

/**
 * DayAgendaList - 모바일 일간 Todo 탭의 '그날 일정' 목록 (US-17, D-022 · MO-10 ③)
 * - 일정과 시간 지정 Todo를 시간순으로 — 줄 모양은 AgendaRows (목록 보기와 같음)
 * - 데이터는 일간 화면(CalendarDaily)이 받아 둔 그날 일정 · 시간 지정 Todo를 그대로 쓴다 — 새 요청 없음 (US-17은 기존 조회)
 * - 빈 날 안내는 모바일 목록·날짜 시트와 같은 기준 (EmptyDay · DayLoadFailed, D-168)
 */
export default function DayAgendaList({ date, onOpenSchedule, onAddSchedule }: DayAgendaListProps) {
  const dispatch = useAppDispatch();
  const schedules = useAppSelector(selectSchedules);
  const todos = useAppSelector(selectScheduledTodos);
  const today = todayInSeoul(useNow());
  const items = useMemo(() => dayAgendaItems(schedules, todos, date), [schedules, todos, date]);
  const title = date === today ? '오늘 일정' : '이날 일정';

  const { isFailed, isKnown, isFiltered } = useDayItemsStatus({ from: date, to: date });
  const { containerRef, markAdd } = useFocusAddedItem<HTMLElement>(date, items.length > 0);
  const add = (on: LocalDate) => {
    markAdd();
    onAddSchedule?.(on);
  };
  const retry = () => {
    void dispatch(refreshSchedules());
    void dispatch(refreshTodos());
  };

  return (
    <section ref={containerRef} className="flex flex-col gap-1.5" aria-label={title}>
      <h2 className="flex items-center gap-1.5 text-sm font-bold">
        <Icon name="calendar" size={18} className="text-tp-primary" />
        {title}
      </h2>
      {isFailed && <DayLoadFailed onRetry={retry} className="py-2" />}
      {items.length === 0 ? (
        isKnown && <EmptyDay date={date} message="이날 일정이 없어요" isFiltered={isFiltered} onAdd={onAddSchedule && add} className="py-2" />
      ) : (
        <AgendaRows label={title} items={items} onOpenSchedule={onOpenSchedule} />
      )}
    </section>
  );
}
