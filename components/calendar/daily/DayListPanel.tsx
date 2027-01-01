"use client";

import { forwardRef, useId } from 'react';

import type { LocalDate, Schedule, Todo } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectCategoriesById } from '@store/slices/categorySlice';
import { setTodoCompleted } from '@store/slices/todoSlice';
import { formatDayTitle } from '@utils/date/dateUtils';
import { useClockText } from '@utils/hooks/useTimeFormat';

import EmptyDay from '../common/EmptyDay';
import { useFocusAddedItem } from '../hooks/useFocusAddedItem';
import { stripeColorOf } from '../utils/calendarUtils';
import type { DayAgendaItem } from '../utils/dayAgendaUtils';

interface DayListPanelProps {
  date: LocalDate;
  items: DayAgendaItem[];
  /** 일정·Todo를 다 받았는지. 받는 중이면 안내 없이 비워 둔다 */
  isLoaded: boolean;
  /** 카테고리 필터를 고른 상태 → 비면 필터 해제부터 안내 (#543) */
  isFiltered: boolean;
  /** 빈 날의 [일정 추가] → 그 날짜로 일정 추가 창 (#543) */
  onAddSchedule?: (date: LocalDate) => void;
  /** 일정·Todo 읽기 실패 → 안내 + [다시 시도] (D-135) */
  isFailed: boolean;
  onRetry: () => void;
  onCollapse: () => void;
  onOpenSchedule: (schedule: Schedule) => void;
  onOpenTodo: (todo: Todo) => void;
}

/** 시간 글자: 종일은 '종일', 이어진 일정은 AgendaRows와 같은 '계속' 표기 (D-135) */
const timeText = (item: DayAgendaItem, clock: (text: string) => string) =>
  item.timeBottom ? `${clock(item.timeTop)}–${clock(item.timeBottom)}` : clock(item.timeTop);

const ITEM_CLASS = 'block w-full min-w-0 rounded-lg px-2.5 py-2 text-left text-[13px] [overflow-wrap:anywhere]';

/**
 * DayListPanel - PC 일간 시간표 오른쪽 날짜별 일정 목록 (D-131·132·135, #449 승인 b35cef0 day-list.html, 규칙 v1.7)
 * - 그날 일정·시간 지정 Todo를 시간표가 이미 받은 데이터로 (새 요청 없음), 순서는 dayAgendaItems
 * - 일정: 제목·시간(종일)·카테고리 이름과 색 → 누르면 상세. Todo: 체크(완료만, 실패하면 되돌림) + 제목 → 상세
 * - 목록만 따로 스크롤. 머리 [접기]는 AppShell이 아닌 CalendarDaily가 다룬다 (접기 상태는 저장하지 않음)
 */
const DayListPanel = forwardRef<HTMLButtonElement, DayListPanelProps>(function DayListPanel(
  { date, items, isLoaded, isFiltered, onAddSchedule, isFailed, onRetry, onCollapse, onOpenSchedule, onOpenTodo },
  collapseRef
) {
  const dispatch = useAppDispatch();
  const categoriesById = useAppSelector(selectCategoriesById);
  const clock = useClockText();
  const headingId = useId();
  const listId = useId();
  const { containerRef, markAdd } = useFocusAddedItem<HTMLElement>(date, items.length > 0);
  const add = (on: LocalDate) => {
    markAdd();
    onAddSchedule?.(on);
  };

  return (
    <aside
      ref={containerRef}
      id={listId}
      aria-labelledby={headingId}
      data-day-list
      className="mb-3 flex w-[280px] shrink-0 flex-col rounded-[10px] border border-tp-line bg-tp-panel p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-[15px] font-bold">
          {formatDayTitle(date)} 일정
        </h2>
        <button
          ref={collapseRef}
          type="button"
          aria-label="일정 목록 접기"
          aria-expanded="true"
          aria-controls={listId}
          onClick={onCollapse}
          className="min-h-9 shrink-0 rounded-lg border border-tp-line px-2.5 text-[13px] font-semibold text-tp-text hover:bg-tp-bg"
        >
          접기
        </button>
      </div>

      {isFailed ? (
        <div role="status" className="flex flex-col items-start gap-2 p-2 text-[13px]">
          <p>일정을 불러오지 못했어요. 다시 시도해 주세요.</p>
          <button type="button" onClick={onRetry} className="min-h-9 rounded-lg bg-tp-primary px-3 font-semibold text-tp-on-primary">
            다시 시도
          </button>
        </div>
      ) : isLoaded && items.length === 0 ? (
        <EmptyDay date={date} message="이날 일정이 없어요." isFiltered={isFiltered} onAdd={onAddSchedule && add} isLive className="p-2" />
      ) : (
        <ul aria-label={`${formatDayTitle(date)} 일정 목록`} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {items.map((item) => {
            const source = item.kind === 'todo' ? item.todo : item.schedule;
            const category = categoriesById.get(source.categoryId) ?? null;
            const details = (
              <>
                <span className="block text-ink/70">{item.kind === 'todo' ? `${timeText(item, clock)} · Todo` : timeText(item, clock)}</span>
                {category && (
                  <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink/70">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: stripeColorOf(category) }} />
                    <span className="min-w-0">{category.name}</span>
                  </span>
                )}
              </>
            );
            if (item.kind === 'schedule') {
              return (
                <li key={`s${source.id}`}>
                  <button type="button" onClick={() => onOpenSchedule(item.schedule)} className={`${ITEM_CLASS} border border-tp-line white-area bg-white text-ink`}>
                    <span className="block font-semibold">{source.title}</span>
                    {details}
                  </button>
                </li>
              );
            }
            const { todo } = item;
            return (
              <li key={`t${todo.id}`} className="flex items-start gap-1 rounded-lg border border-tp-line white-area bg-white p-1 text-ink">
                <input
                  type="checkbox"
                  aria-label={`${todo.title} 완료`}
                  checked={todo.completed}
                  onChange={() => void dispatch(setTodoCompleted({ id: todo.id, completed: !todo.completed }))}
                  className="mx-1.5 mt-2.5 h-5 w-5 shrink-0 accent-tp-primary"
                />
                <button type="button" onClick={() => onOpenTodo(todo)} className={`${ITEM_CLASS} px-1.5 py-1.5`}>
                  <span className="block font-semibold">
                    <span className={todo.completed ? 'line-through opacity-70' : ''}>{todo.title}</span>
                    {todo.completed && <span className="ml-1.5 text-[12px] font-medium">완료</span>}
                  </span>
                  {details}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
});

export default DayListPanel;
