"use client";

import { useEffect, useMemo, useRef, type ReactNode } from 'react';

import type { Id, LocalDate, Schedule, Todo } from '@/types/api';
import type { MobileDayTabKey, SidebarItemType } from '@/types/calendar';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { buildMobileDayTabs } from '@components/sidebar/sidebarItems';
import { selectSidebarItems } from '@store/slices/settingsSlice';
import { useLeaveGuard } from '@components/dialog/LeaveGuard';
import { selectMobileDayTab, selectViewDate, setMobileDayTab } from '@store/slices/calendarSlice';
import { selectCategoriesById } from '@store/slices/categorySlice';
import { refreshSchedules } from '@store/slices/scheduleSlice';
import { refreshTodos } from '@store/slices/todoSlice';

import { formatDayTitle, fromLocalDate, todayInSeoul } from '@utils/date/dateUtils';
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

import DayListPanel from './DayListPanel';
import { useRevealDraft, useTimetableQuickAdd, type TimetableSlot } from '../hooks/useQuickAddSlot';
import { useDayListOpen } from '../hooks/useDayListOpen';
import { useDayItemsStatus } from '../hooks/useDayItemsStatus';
import { useDdayMarks } from '../hooks/useDdayMarks';
import { useScheduleRange } from '../hooks/useScheduleRange';
import { useTimetableTodos } from '../hooks/useTimetableTodos';
import { useTimetableScroll } from '../hooks/useTimetableScroll';
import type { CalendarDay } from '../utils/calendarUtils';
import { dayAgendaItems } from '../utils/dayAgendaUtils';
import {
  DEFAULT_TIMETABLE_HOURS,
  getHourLabels,
  layoutDayBlocks,
  nowLineMinutes,
  type MinuteRange,
  type TimetableDraft,
} from '../utils/timetableUtils';

interface CalendarDailyProps {
  /** PC·태블릿(PC-03) / 모바일(MO-03) */
  variant: 'pc' | 'mobile';
  onOpenSchedule: (schedule: Schedule) => void;
  /** 시간표의 Todo 블록 제목을 누름 → Todo 수정 창 (US-15, US-12) */
  onOpenTodo?: (todo: Todo) => void;
  /** 빈 시간을 누름 → 빠른 추가 (US-10) */
  onAddAt?: (slot: TimetableSlot) => void;
  /** PC 오른쪽 목록이 비었을 때 [일정 추가] → 그 날짜로 일정 추가 창 (#543) */
  onAddSchedule?: (date: LocalDate) => void;
  /** 종일 줄 맨 위 D-Day 칩을 누름 → 그 D-Day 수정 창 (US-23) */
  onOpenDday?: (ddayId: Id) => void;
  /** 빠른 추가 중 임시 블록 (D-017) */
  draft?: TimetableDraft | null;
  /** 임시 블록 손잡이·몸통을 끌어 시간을 바꿀 때 (D-053) */
  onDraftChange?: (range: MinuteRange) => void;
  /**
   * 모바일 일간 탭 내용 (US-25 연결 지점, D-049). 꽂은 탭만 눌리고, 고르면 시간표 대신 그 내용을 그린다.
   * 내용은 AppShell의 dayTabSlots 한 곳에서 꽂는다
   */
  tabContent?: Partial<Record<SidebarItemType, ReactNode>>;
  /**
   * 시간표 위에 띄우는 안내 (US-18 시간 미지정 Todo, PC-03 ⑧ · MO-03 ③). 시간표 탭에서만 보인다.
   * 내용은 AppShell이 꽂는다 (달력은 Todo 기능을 모름)
   */
  timetableNotice?: ReactNode;
  /** 화면 아래를 가리는 높이 (모바일 빠른 추가 시트). 임시 블록이 그 위로 보이게 스크롤한다 (MO-12) */
  coverBottom?: number;
}

/** 크기 (화면기획서 PC-03 · MO-03) */
const SIZE = {
  pc: { hourHeight: 48, timeColumn: 60, fontSize: 13 },
  mobile: { hourHeight: 46, timeColumn: 50, fontSize: 12 },
} as const;

/**
 * CalendarDaily - 일간 시간표 (US-08, PC-03 · MO-03)
 * - 맨 위 종일 줄 + 시간표(항상 00:00~24:00 스크롤, D-046) + 현재 시각 선(오늘일 때, CAL-06)
 * - PC 블록은 제목 + `일정 · 10:00-11:00 · 장소`, 시간표 폭 전체 (D-048). 모바일은 제목만
 * - 모바일 탭: 시간표 + 사이드바 항목(설정 순서, 끈 것 숨김), 좁으면 좌우 스크롤 (D-049)
 * - 세로 위치는 주간과 같은 규칙: 시간표끼리 바꾸면 보던 시간 유지, 월간에서 오면 처음 위치 (useTimetableScroll)
 * - 빈 시간을 누르면 빠른 추가 + 점선 임시 블록 (US-10, D-017)
 * - 시간 지정 Todo 블록(US-15)은 일정과 같이 칸을 나눈다. 시간 없는 Todo 안내(US-18)는 timetableNotice로 받는다. D-Day(US-23)는 종일 줄 맨 위 칩
 */
export default function CalendarDaily({ variant, onOpenSchedule, onOpenTodo = NO_OP, onAddAt, onAddSchedule, onOpenDday, draft, onDraftChange, coverBottom = 0, tabContent, timetableNotice }: CalendarDailyProps) {
  const dispatch = useAppDispatch();
  /** 탭을 바꾸기 전에 쓰던 일기 확인 (06 일기 작성 취소) */
  const { guard } = useLeaveGuard();
  const viewDate = useAppSelector(selectViewDate);
  const categoriesById = useAppSelector(selectCategoriesById);
  const size = SIZE[variant];
  const isMobile = variant === 'mobile';
  const hours = DEFAULT_TIMETABLE_HOURS;
  const hourLabels = getHourLabels(hours);
  const timetableDisplay = useTimetableDisplay();

  const now = useNow();
  const today = todayInSeoul(now);

  const day: CalendarDay = useMemo(() => {
    const date = fromLocalDate(viewDate);
    return { date: viewDate, dayOfMonth: date.getDate(), weekday: date.getDay(), inMonth: true, isToday: viewDate === today };
  }, [viewDate, today]);
  const days = useMemo(() => [day], [day]);
  const range = useMemo(() => ({ from: viewDate, to: viewDate }), [viewDate]);

  const { schedules, isLoaded, loadedSchedules } = useScheduleRange(range);
  const todos = useTimetableTodos(range);
  const dayItems = useDayItemsStatus(range);

  // PC 오른쪽 날짜별 목록 (D-131·132·135): 시간표가 받은 일정·Todo 그대로, 접기 상태는 저장하지 않음
  const rowRef = useRef<HTMLDivElement>(null);
  const dayList = useDayListOpen(rowRef, !isMobile);
  const showDayList = !isMobile && dayList.isOpen;
  const dayListItems = useMemo(() => dayAgendaItems(schedules, todos, viewDate), [schedules, todos, viewDate]);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);
  /** 접기·펼치기를 누른 뒤 초점을 옮길 곳 (자동으로 접힐 때는 옮기지 않음) */
  const focusAfterToggle = useRef<'collapse' | 'expand' | null>(null);
  useEffect(() => {
    const target = focusAfterToggle.current === 'expand' ? expandRef.current : focusAfterToggle.current === 'collapse' ? collapseRef.current : null;
    focusAfterToggle.current = null;
    target?.focus();
  }, [showDayList]);
  const retryDayList = () => {
    void dispatch(refreshSchedules());
    void dispatch(refreshTodos());
  };
  const ddayChips = useDdayMarks(range);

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
  const scrollbarWidth = useScrollbarWidth(scrollRef);
  const quickAdd = useTimetableQuickAdd({ hourHeight: size.hourHeight, enableDragCreate: !isMobile, onAddAt, draft, onDraftChange });
  const draftRef = useRef<HTMLDivElement>(null);
  const dayDraft = quickAdd.draftFor(viewDate);
  const visibleDraft = draft?.date === viewDate ? draft : null;
  useRevealDraft(scrollRef, draftRef, visibleDraft, coverBottom);

  const selectedTab = useAppSelector(selectMobileDayTab);
  const enabledTabs = useMemo(() => new Set(Object.keys(tabContent ?? {}) as SidebarItemType[]), [tabContent]);
  const sidebarItems = useAppSelector(selectSidebarItems);
  const tabs = buildMobileDayTabs(sidebarItems, enabledTabs);
  // 고른 탭에 내용이 없거나(PC·내용을 뺀 경우) 설정에서 끈 탭이면 시간표 (US-21)
  const activeTab: MobileDayTabKey =
    isMobile && selectedTab !== 'TIMETABLE' && tabContent?.[selectedTab] && tabs.some((tab) => tab.key === selectedTab) ? selectedTab : 'TIMETABLE';
  const activeTabLabel = tabs.find((tab) => tab.key === activeTab)?.label ?? '';

  const nowMinutes = day.isToday ? nowLineMinutes(now, hours) : null;
  const gridColumns = { gridTemplateColumns: `${size.timeColumn}px minmax(0, 1fr)` };

  return (
    <div ref={rowRef} className={`flex min-h-0 flex-1 ${isMobile ? 'flex-col px-3' : 'gap-4 px-4 pt-4'}`} role="group" aria-label="일간 시간표">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {isMobile ? (
        <div
          role="tablist"
          aria-label="일간 보기"
          data-swipe-ignore
          className="mb-2 flex shrink-0 gap-0.5 overflow-x-auto rounded-[10px] border border-tp-line bg-tp-panel p-[3px]"
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={tab.key === activeTab}
              disabled={!tab.enabled}
              onClick={() => guard(() => dispatch(setMobileDayTab(tab.key)))}
              className={`min-w-[64px] flex-1 shrink-0 whitespace-nowrap rounded-[7px] px-2.5 py-[7px] text-[13px] disabled:opacity-40 ${
                tab.key === activeTab ? 'bg-tp-primary font-semibold text-tp-on-primary' : 'font-medium text-tp-text'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold">시간표</h2>
          {!showDayList && (
            <button
              ref={expandRef}
              type="button"
              aria-expanded="false"
              onClick={() => {
                focusAfterToggle.current = 'collapse';
                dayList.open();
              }}
              className="min-h-9 shrink-0 rounded-lg border border-tp-line bg-tp-panel px-2.5 text-[13px] font-semibold text-tp-text"
            >
              일정 목록 펼치기
            </button>
          )}
        </div>
      )}

      {activeTab !== 'TIMETABLE' && (
        <div role="tabpanel" aria-label={activeTabLabel} className="flex min-h-0 flex-1 flex-col">
          {tabContent?.[activeTab]}
        </div>
      )}

      {/* 시간표 탭: 다른 탭을 보는 동안에도 숨겨 두기만 한다 (돌아왔을 때 보던 시간 그대로) */}
      <div hidden={activeTab !== 'TIMETABLE'} className={`min-h-0 flex-1 flex-col ${activeTab === 'TIMETABLE' ? 'flex' : 'hidden'}`}>
        {/* 맨 위 종일 줄 (US-08 AC, D-052: 3줄 + n) */}
        <AllDayRow
          dates={[viewDate]}
          schedules={schedules}
          categoriesById={categoriesById}
          labelWidth={size.timeColumn}
          labelClassName="justify-end pr-2 text-[11px] text-tp-muted"
          paddingRight={scrollbarWidth}
          minHeight={isMobile ? 26 : 32}
          onOpen={onOpenSchedule}
          ddayChips={ddayChips}
          onOpenDday={onOpenDday}
        />

        {/* 시간표 */}
        <div className="relative flex min-h-0 flex-1 flex-col">
        <TimetableScrollArea
          ref={scrollRef}
          onScroll={handleScroll}
          style={visibleDraft && coverBottom ? { paddingBottom: coverBottom } : isMobile && timetableNotice ? { paddingBottom: MOBILE_NOTICE_SPACE } : undefined}
        >
          <div className="relative grid" style={{ ...gridColumns, height: hourLabels.length * size.hourHeight }}>
            <HourLabels
            {...timetableDisplay}
              labels={hourLabels}
              hourHeight={size.hourHeight}
              width={size.timeColumn - 4}
              className={`pr-2 ${isMobile ? 'text-[10px]' : 'text-[11px]'}`}
            />
            <div />
            <div role="group" aria-label={`${formatDayTitle(viewDate)} 시간표`} className="relative" {...quickAdd.columnProps(viewDate)}>
              <div className="relative h-full">
                {layoutDayBlocks(schedules, viewDate, hours, todos).map((layout) =>
                  layout.schedule ? (
                    <TimetableBlock
                      key={`s${layout.schedule.id}`}
                      layout={layout}
                      category={categoriesById.get(layout.schedule.categoryId) ?? null}
                      hourHeight={size.hourHeight}
                      fontSize={size.fontSize}
                      onOpen={onOpenSchedule}
                      showDetail={!isMobile}
                    />
                  ) : (
                    <TimetableTodoBlock
                      key={`t${layout.todo.id}-${layout.top}`}
                      layout={layout}
                      category={categoriesById.get(layout.todo.categoryId) ?? null}
                      hourHeight={size.hourHeight}
                      fontSize={size.fontSize}
                      onOpen={onOpenTodo}
                    />
                  )
                )}
              </div>
              {dayDraft && (
                <DraftBlock
                  ref={draftRef}
                  draft={dayDraft.draft}
                  hourHeight={size.hourHeight}
                  fontSize={size.fontSize}
                  onGripDown={dayDraft.isAdjustable ? quickAdd.startDrag : undefined}
                />
              )}
              {nowMinutes !== null && <NowLine minutes={nowMinutes} hourHeight={size.hourHeight} now={now} />}
            </div>
          </div>
        </TimetableScrollArea>
        {timetableNotice}
        </div>
      </div>
      </div>
      {showDayList && (
        <DayListPanel
          ref={collapseRef}
          date={viewDate}
          items={dayListItems}
          isLoaded={dayItems.isKnown}
          isFailed={dayItems.isFailed}
          isFiltered={dayItems.isFiltered}
          onAddSchedule={onAddSchedule}
          onRetry={retryDayList}
          onCollapse={() => {
            focusAfterToggle.current = 'expand';
            dayList.close();
          }}
          onOpenSchedule={onOpenSchedule}
          onOpenTodo={onOpenTodo}
        />
      )}
    </div>
  );
}

const NO_OP = () => undefined;

/** 모바일: 아래 떠 있는 안내 줄(MO-03 ③)이 시간표 맨 아래(23시)를 가리지 않게 남기는 여백 */
const MOBILE_NOTICE_SPACE = 76;
