"use client";

import { useMemo, useRef } from 'react';

import type { Id, LocalDate, Schedule, Todo } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { openDayView, selectDate, selectSelectedDate, selectViewDate } from '@store/slices/calendarSlice';
import { selectCategoriesById } from '@store/slices/categorySlice';

import { selectShowWeekNumbers, selectWeekStartDay } from '@store/slices/settingsSlice';
import { formatDayTitle, todayInSeoul } from '@utils/date/dateUtils';
import { useNow } from '@utils/hooks/useNow';
import { useTimetableDisplay } from '@utils/hooks/useTimeFormat';
import { useScrollbarWidth } from '@utils/hooks/useScrollbarWidth';

import AllDayRow from '../common/AllDayRow';
import DraftBlock from '../common/DraftBlock';
import HourLabels from '../common/HourLabels';
import NowLine from '../common/NowLine';
import TimetableBlock from '../common/TimetableBlock';
import TimetableScrollArea from '../common/TimetableScrollArea';
import TimetableTodoBlock from '../common/TimetableTodoBlock';
import { useRevealDraft, useTimetableQuickAdd, type TimetableSlot } from '../hooks/useQuickAddSlot';
import { useDdayMarks } from '../hooks/useDdayMarks';
import { useScheduleRange } from '../hooks/useScheduleRange';
import { useTimetableTodos } from '../hooks/useTimetableTodos';
import { useTimetableScroll } from '../hooks/useTimetableScroll';
import { rowWeekNumber, weekdayTextClass, type CalendarDay } from '../utils/calendarUtils';
import {
  DEFAULT_TIMETABLE_HOURS,
  buildThreeDays,
  buildWeekDays,
  getHourLabels,
  getThreeDayRange,
  getWeekRange,
  layoutDayBlocks,
  nowLineMinutes,
  type MinuteRange,
  type TimetableDraft,
} from '../utils/timetableUtils';

interface CalendarWeeklyProps {
  /** PC·태블릿(PC-02) / 모바일 7칸(MO-05) */
  variant: 'pc' | 'mobile';
  /** 한 주 7칸(기본) / 모바일 3일 보기 3칸 — 보는 날이 맨 왼쪽 (US-29, MO-20 · D-025) */
  span?: 'week' | 'threeDays';
  onOpenSchedule: (schedule: Schedule) => void;
  /** 시간표의 Todo 블록 제목을 누름 → Todo 수정 창 (US-15, US-12) */
  onOpenTodo?: (todo: Todo) => void;
  /** 빈 시간을 누름 → 빠른 추가 (US-10) */
  onAddAt?: (slot: TimetableSlot) => void;
  /** 종일 줄 맨 위 D-Day 칩을 누름 → 그 D-Day 수정 창 (US-23) */
  onOpenDday?: (ddayId: Id) => void;
  /** 빠른 추가 중 임시 블록 (D-017) */
  draft?: TimetableDraft | null;
  /** 임시 블록 손잡이·몸통을 끌어 시간을 바꿀 때 (D-053) */
  onDraftChange?: (range: MinuteRange) => void;
  /** 화면 아래를 가리는 높이 (모바일 빠른 추가 시트). 임시 블록이 그 위로 보이게 스크롤한다 (MO-12) */
  coverBottom?: number;
}

/** 크기 (화면기획서 PC-02 · MO-05) */
const SIZE = {
  pc: { hourHeight: 46, timeColumn: 56, fontSize: 11 },
  mobile: { hourHeight: 38, timeColumn: 30, fontSize: 10 },
} as const;

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * CalendarWeekly - 주간 시간표 (US-07, PC-02 · MO-05)
 * - 7일 머리글(오늘 강조) + 종일 줄 + 시간표(항상 00:00~24:00을 그리고 스크롤, 1시간 간격, D-046)
 * - 현재 시각 선은 오늘 칸에만, 1분마다 갱신 (CAL-06)
 * - 세로 위치는 D-046 규칙 (시간표끼리 바꾸면 보던 시간 유지, 월간에서 오면 처음 위치) — useTimetableScroll
 * - 겹치는 일정은 나란히, 시각 있는 여러 날 일정은 날마다 나눠서 (D-045)
 * - 날짜 머리글: 한 번 누르면 그날 선택, 두 번 누르면 일간 (월간과 같게, D-015·D-041)
 * - 빈 시간을 누르면 빠른 추가 + 그날 칸에 점선 임시 블록 (US-10, D-017 · D-021)
 * - 3일 보기(span='threeDays', MO-20): 보는 날부터 3칸. 블록·종일 줄·빠른 추가·D-Day 칩 규칙은 같다 (D-025)
 * - 시간 지정 Todo 블록(US-15): 일정과 같이 칸을 나누고, 체크박스로 바로 완료 · 제목은 Todo 수정 창. D-Day(US-23)는 종일 줄 맨 위 칩
 */
export default function CalendarWeekly({ variant, span = 'week', onOpenSchedule, onOpenTodo = NO_OP, onAddAt, onOpenDday, draft, onDraftChange, coverBottom = 0 }: CalendarWeeklyProps) {
  const dispatch = useAppDispatch();
  const viewDate = useAppSelector(selectViewDate);
  const selectedDate = useAppSelector(selectSelectedDate);
  const categoriesById = useAppSelector(selectCategoriesById);
  const size = SIZE[variant];
  const isMobile = variant === 'mobile';
  const hours = DEFAULT_TIMETABLE_HOURS;
  const hourLabels = getHourLabels(hours);
  const timetableDisplay = useTimetableDisplay();

  const now = useNow();
  const today = todayInSeoul(now);

  const isThreeDays = span === 'threeDays';
  const weekStart = useAppSelector(selectWeekStartDay);
  const days = useMemo(
    () => (isThreeDays ? buildThreeDays(viewDate, today) : buildWeekDays(viewDate, weekStart, today)),
    [isThreeDays, viewDate, weekStart, today]
  );
  const dates = useMemo(() => days.map((day) => day.date), [days]);
  const showWeekNumber = useAppSelector(selectShowWeekNumbers) && !isMobile && !isThreeDays;
  const weekNumber = rowWeekNumber(days[0].date);
  const range = useMemo(() => (isThreeDays ? getThreeDayRange(viewDate) : getWeekRange(viewDate, weekStart)), [isThreeDays, viewDate, weekStart]);

  const { schedules, isLoaded, loadedSchedules } = useScheduleRange(range);
  const todos = useTimetableTodos(range);
  const ddayChips = useDdayMarks(range);

  const nowMinutes = nowLineMinutes(now, hours);

  // 세로 위치: 보던 시간 유지 또는 처음 위치 (D-046)
  const scrollRef = useRef<HTMLDivElement>(null);
  const { handleScroll } = useTimetableScroll({
    scrollRef,
    days,
    schedules: loadedSchedules,
    isLoaded,
    hourHeight: size.hourHeight,
    hourCount: hourLabels.length,
    now,
  });

  const gridColumns = { gridTemplateColumns: `${size.timeColumn}px repeat(${days.length}, minmax(0, 1fr))` };
  // 시간표 스크롤바 폭만큼 머리글·종일 줄도 비워 세로선을 맞춘다
  const scrollbarWidth = useScrollbarWidth(scrollRef);
  const headerStyle = { ...gridColumns, paddingRight: scrollbarWidth };

  const handleSelect = (day: CalendarDay) => dispatch(selectDate(day.date));
  const quickAdd = useTimetableQuickAdd({ hourHeight: size.hourHeight, enableDragCreate: !isMobile, onAddAt, draft, onDraftChange });
  const draftRef = useRef<HTMLDivElement>(null);
  const weekDraft = draft && days.some((day) => day.date === draft.date) ? draft : null;
  useRevealDraft(scrollRef, draftRef, weekDraft, coverBottom);
  const renderDraft = (date: LocalDate) => {
    const found = quickAdd.draftFor(date);
    if (!found) return null;
    return (
      <DraftBlock
        ref={found.isAdjustable ? draftRef : undefined}
        draft={found.draft}
        hourHeight={size.hourHeight}
        fontSize={size.fontSize}
        onGripDown={found.isAdjustable ? quickAdd.startDrag : undefined}
      />
    );
  };

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${isMobile ? 'px-2' : ''}`} role="group" aria-label={isThreeDays ? '3일 시간표' : '주간 시간표'}>
      {/* 요일·날짜 머리글 */}
      <div className="grid border-b border-tp-line" style={headerStyle}>
        {/* PC 주간 주차: 시간 눈금 위, 월간 주차 칸과 같은 모양 (D-130·136, #458 v1.8). 모바일 주간·3일은 범위 밖 */}
        {showWeekNumber ? (
          <div
            className="m-1 flex items-center justify-center rounded-md bg-tp-theme2 text-[11px] font-bold text-tp-on-theme2"
          >
            <span aria-hidden="true">{weekNumber}주</span>
            <span className="sr-only">{`${weekNumber}주차`}</span>
          </div>
        ) : (
          <div />
        )}
        {days.map((day) => {
          const isSelected = day.date === selectedDate && !day.isToday;
          return (
            <button
              key={day.date}
              type="button"
              aria-label={formatDayTitle(day.date)}
              aria-current={day.isToday ? 'date' : undefined}
              aria-pressed={day.date === selectedDate}
              onClick={() => handleSelect(day)}
              onDoubleClick={() => dispatch(openDayView(day.date))}
              className={`flex items-center justify-center rounded-md ${isMobile ? 'flex-col gap-px py-1' : 'gap-1 py-2'}`}
              style={isSelected ? { boxShadow: 'inset 0 0 0 2px var(--tp-mark)' } : undefined}
            >
              <span className={isMobile ? `text-[10px] ${weekdayTextClass(day.weekday) ?? 'text-tp-muted'}` : 'text-xs text-tp-muted'}>
                {WEEKDAY_LABELS[day.weekday]}
              </span>
              <span
                className={`font-bold ${isMobile ? 'text-[13px]' : 'text-[15px]'} ${
                  day.isToday ? `rounded-full bg-tp-primary text-tp-on-primary ${isMobile ? 'px-[5px]' : 'px-2'}` : 'text-tp-text'
                }`}
              >
                {day.dayOfMonth}
              </span>
            </button>
          );
        })}
      </div>

      {/* 종일 줄 (PC-02 ⑤, D-052) */}
      <AllDayRow
        dates={dates}
        schedules={schedules}
        categoriesById={categoriesById}
        compact={isMobile}
        labelWidth={size.timeColumn}
        labelClassName={`justify-center text-tp-muted ${isMobile ? 'text-[9px]' : 'text-[11px]'}`}
        showDayLines
        paddingRight={scrollbarWidth}
        minHeight={isMobile ? 24 : 32}
        onOpen={onOpenSchedule}
        ddayChips={ddayChips}
        onOpenDday={onOpenDday}
      />

      {/* 시간표 */}
      <TimetableScrollArea
        ref={scrollRef}
        onScroll={handleScroll}
        style={weekDraft && coverBottom ? { paddingBottom: coverBottom } : undefined}
      >
        <div className="relative grid" style={{ ...gridColumns, height: hourLabels.length * size.hourHeight }}>
          <HourLabels
            {...timetableDisplay}
            labels={hourLabels}
            hourHeight={size.hourHeight}
            width={size.timeColumn - (isMobile ? 3 : 0)}
            hourOnly={isMobile}
            className={isMobile ? 'text-[9px]' : 'pr-2 text-[11px]'}
          />
          <div />
          {days.map((day) => (
            <div
              key={day.date}
              role="group"
              aria-label={`${formatDayTitle(day.date)} 시간표`}
              className="relative border-l border-tp-line"
              {...quickAdd.columnProps(day.date)}
            >
              {layoutDayBlocks(schedules, day.date, hours, todos).map((layout) =>
                layout.schedule ? (
                  <TimetableBlock
                    key={`s${layout.schedule.id}`}
                    layout={layout}
                    category={categoriesById.get(layout.schedule.categoryId) ?? null}
                    hourHeight={size.hourHeight}
                    fontSize={size.fontSize}
                    onOpen={onOpenSchedule}
                    showLink={!isMobile}
                  />
                ) : (
                  <TimetableTodoBlock
                    key={`t${layout.todo.id}-${layout.top}`}
                    layout={layout}
                    category={categoriesById.get(layout.todo.categoryId) ?? null}
                    hourHeight={size.hourHeight}
                    fontSize={size.fontSize}
                    onOpen={onOpenTodo}
                    compact={isMobile}
                  />
                )
              )}
              {renderDraft(day.date)}
              {day.isToday && nowMinutes !== null && (
                <NowLine minutes={nowMinutes} hourHeight={size.hourHeight} now={now} showDot={!isMobile} />
              )}
            </div>
          ))}
        </div>
      </TimetableScrollArea>
    </div>
  );
}

const NO_OP = () => undefined;
