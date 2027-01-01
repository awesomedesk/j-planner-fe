"use client";

import { useMemo } from 'react';

import type { Id, LocalDate, Schedule } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { openDayView, selectViewDate } from '@store/slices/calendarSlice';
import { refreshSchedules } from '@store/slices/scheduleSlice';
import { selectWeekStartDay } from '@store/slices/settingsSlice';
import { refreshTodos } from '@store/slices/todoSlice';
import { formatDayTitle, todayInSeoul } from '@utils/date/dateUtils';
import { focusMain } from '@utils/dom/returnFocus';
import { useNow } from '@utils/hooks/useNow';

import AgendaRows from '../common/AgendaRows';
import DdayMarkChip from '../common/DdayMarkChip';
import EmptyDay, { DAY_ACTION_CLASS } from '../common/EmptyDay';
import { useDayItemsStatus } from '../hooks/useDayItemsStatus';
import { useDdayMarks } from '../hooks/useDdayMarks';
import { useFocusAddedItem } from '../hooks/useFocusAddedItem';
import { useScheduleRange } from '../hooks/useScheduleRange';
import { useTimetableTodos } from '../hooks/useTimetableTodos';
import { weekdayTextClass, type CalendarDay } from '../utils/calendarUtils';
import type { DdayChipItem } from '../utils/ddayMarkUtils';
import { dayAgendaItems, type DayAgendaItem } from '../utils/dayAgendaUtils';
import { buildWeekDays, getWeekRange } from '../utils/timetableUtils';

interface CalendarListProps {
  onOpenSchedule: (schedule: Schedule) => void;
  /** 빈 날의 [일정 추가] → 그 날짜로 일정 추가 창 (#543) */
  onAddSchedule?: (date: LocalDate) => void;
  /** D-Day 칩 → 그 D-Day 수정 창 (US-23) */
  onOpenDday?: (ddayId: Id) => void;
}

/**
 * CalendarList - 모바일 목록 보기: 한 주를 요일별로 (US-29, D-022 · MO-19)
 * - 보는 날이 들어 있는 주(주 시작 요일 기준) 7일을 위에서 아래로. 스와이프는 한 주씩 (AppShell · calendarSlice)
 * - 날마다: 날짜 머리(오늘 강조, 누르면 그날 일간) + D-Day 칩 + 일정과 시간 지정 Todo를 시간순으로 (일간 Todo 탭의 그날 일정과 같은 줄, AgendaRows)
 * - 그날 아무것도 없으면 '일정이 없어요' + [일정 추가]. 카테고리 필터를 고른 상태면 [필터 해제]부터,
 *   받는 중이면 비워 두고, 실패하면 맨 위에 안내 + [다시 시도] (#543)
 * - 아래 여백(pb·scroll-pb)은 + 버튼 자리: 초점이 옮겨 갈 때도 + 뒤에 숨지 않는다 (#443)
 */
export default function CalendarList({ onOpenSchedule, onAddSchedule, onOpenDday }: CalendarListProps) {
  const dispatch = useAppDispatch();
  const viewDate = useAppSelector(selectViewDate);
  const today = todayInSeoul(useNow());

  const weekStart = useAppSelector(selectWeekStartDay);
  const days = useMemo(() => buildWeekDays(viewDate, weekStart, today), [viewDate, weekStart, today]);
  const range = useMemo(() => getWeekRange(viewDate, weekStart), [viewDate, weekStart]);
  const { schedules } = useScheduleRange(range);
  const todos = useTimetableTodos(range);
  const { isFailed, isKnown, isFiltered } = useDayItemsStatus(range);
  const ddayChips = useDdayMarks(range);
  const retry = () => {
    // 누른 버튼이 없어지므로 본문으로
    focusMain();
    void dispatch(refreshSchedules());
    void dispatch(refreshTodos());
  };

  return (
    <section aria-label="목록 보기" className="min-h-0 flex-1 overflow-y-auto scroll-pb-24 px-3 pb-24 pt-2">
      {isFailed && (
        <div role="status" className="flex flex-col items-start gap-2 py-2 text-[13px]">
          <p>일정을 불러오지 못했어요. 다시 시도해 주세요.</p>
          <button type="button" onClick={retry} className={DAY_ACTION_CLASS}>
            다시 시도
          </button>
        </div>
      )}
      {days.map((day) => (
        <ListDay
          key={day.date}
          day={day}
          items={dayAgendaItems(schedules, todos, day.date)}
          chips={ddayChips.get(day.date) ?? []}
          isEmptyKnown={isKnown}
          isFiltered={isFiltered}
          onAdd={onAddSchedule}
          onOpenSchedule={onOpenSchedule}
          onOpenDday={onOpenDday}
        />
      ))}
    </section>
  );
}

interface ListDayProps {
  day: CalendarDay;
  items: DayAgendaItem[];
  chips: DdayChipItem[];
  /** 항목이 없을 때 비었다고 해도 되는지 */
  isEmptyKnown: boolean;
  isFiltered: boolean;
  onAdd?: (date: LocalDate) => void;
  onOpenSchedule: (schedule: Schedule) => void;
  onOpenDday?: (ddayId: Id) => void;
}

/** 목록의 하루: 날짜 머리 + D-Day 칩 + 항목 또는 빈 날 안내 */
function ListDay({ day, items, chips, isEmptyKnown, isFiltered, onAdd, onOpenSchedule, onOpenDday }: ListDayProps) {
  const dispatch = useAppDispatch();
  const title = formatDayTitle(day.date);
  const { containerRef, markAdd } = useFocusAddedItem<HTMLElement>(day.date, items.length > 0);
  const add = (date: LocalDate) => {
    markAdd();
    onAdd?.(date);
  };
  return (
    <section
      ref={containerRef}
      aria-label={title}
      aria-current={day.isToday ? 'date' : undefined}
      className="flex flex-col gap-1.5 border-b border-tp-line py-3 last:border-b-0"
    >
      <h2 className="text-sm font-bold">
        <button
          type="button"
          aria-label={`${title} 하루 계획 보기`}
          onClick={() => dispatch(openDayView(day.date))}
          className="-my-1 flex items-center gap-1.5 py-1"
        >
          <span className={weekdayTextClass(day.weekday) ?? undefined}>{title}</span>
          {day.isToday && (
            <span className="rounded-full bg-tp-primary px-1.5 py-px text-[11px] text-tp-on-primary">오늘</span>
          )}
        </button>
      </h2>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => (
            <DdayMarkChip key={`${chip.ddayId}-${chip.label}`} chip={chip} onOpen={onOpenDday} />
          ))}
        </div>
      )}
      {items.length === 0 ? (
        isEmptyKnown && <EmptyDay date={day.date} message="일정이 없어요" isFiltered={isFiltered} onAdd={onAdd && add} />
      ) : (
        <AgendaRows label={`${title} 일정`} items={items} onOpenSchedule={onOpenSchedule} />
      )}
    </section>
  );
}
