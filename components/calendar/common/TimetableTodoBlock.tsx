"use client";

import { useRef, type MouseEvent } from 'react';

import type { Category, Todo } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectShowSmallTodoCheckboxes } from '@store/slices/settingsSlice';
import { setTodoCompleted } from '@store/slices/todoSlice';
import { useClockText } from '@utils/hooks/useTimeFormat';

import { stripeColorOf } from '../utils/calendarUtils';
import { lineClampFor, minutesToClock, clockToMinutes, type TodoBlockLayout } from '../utils/timetableUtils';

interface TimetableTodoBlockProps {
  layout: TodoBlockLayout;
  category: Category | null;
  /** 1시간 높이 (px) */
  hourHeight: number;
  /** 제목 글자 크기 (px) */
  fontSize: number;
  onOpen: (todo: Todo) => void;
  /** 좁은 칸(모바일 7칸): 체크박스를 작게, 띠 4px */
  compact?: boolean;
}

/** 블록 사이 틈 (위아래·오른쪽 1px) — 일정 블록과 같게 */
const GAP = 1;
/** 색을 고르지 않은 Todo의 테두리 = 테마 Theme2 (D-030) */
const THEME2 = 'var(--tp-theme2)';

const timeText = (todo: Todo, clock: (hhmm: string) => string) => {
  const { start, durationMinutes } = todo.time!;
  const end = (clockToMinutes(start) + durationMinutes) % 1440;
  return `${clock(start)}~${clock(minutesToClock(end))}`;
};

/**
 * TimetableTodoBlock - 시간표(주간·일간)의 시간 지정 Todo 블록 (US-15, D-007 · D-019)
 * - 왼쪽 카테고리 띠 + 흰 바탕 + 항목 색(없으면 Theme2) 테두리 + 체크박스
 * - 체크박스로 바로 완료 (박스와 같이 바뀜). 완료해도 블록은 남고 체크 + 줄 긋기
 * - 완료 영역은 블록 안쪽이 52×24px 이상이면 폭 24px × 전체 높이, 작으면 체크칸 크기 그대로 (D-154, 공통 규칙 v1.12)
 * - 달력 설정에서 작은 체크칸을 숨기면 작은 블록은 체크칸 없이 전체가 수정 창, 완료는 줄 긋기 + 제목 앞 ✓ (D-154)
 * - 그 밖(제목·띠·여백)을 누르면 Todo 수정 창 (US-12)
 */
export default function TimetableTodoBlock({ layout, category, hourHeight, fontSize, onOpen, compact = false }: TimetableTodoBlockProps) {
  const clock = useClockText();
  const dispatch = useAppDispatch();
  const showSmallCheckbox = useAppSelector(selectShowSmallTodoCheckboxes);
  const { todo } = layout;
  const toPx = (minutes: number) => (minutes / 60) * hourHeight;
  const height = toPx(layout.height);
  const stripe = compact ? 4 : 5;
  /** 체크칸이 없는 작은 칸에서 완료를 알리는 표시 */
  const isMarked = todo.completed && !showSmallCheckbox;
  const titleRef = useRef<HTMLButtonElement>(null);
  const openForm = (event: MouseEvent) => {
    event.stopPropagation();
    // 띠·여백을 눌렀어도 창을 닫으면 이 블록으로 초점이 돌아오게
    titleRef.current?.focus({ preventScroll: true });
    onOpen(todo);
  };

  return (
    <div
      data-block
      className="absolute"
      style={{
        top: `${toPx(layout.top)}px`,
        height: `${height}px`,
        left: `${(layout.column / layout.columns) * 100}%`,
        width: `${100 / layout.columns}%`,
        padding: `${GAP}px ${GAP}px ${GAP}px 0`,
      }}
    >
      <div
        data-todo-block
        // 체크칸 밖(제목·띠·여백)은 어디를 눌러도 수정 창. 키보드는 제목 버튼의 click이 여기로 올라온다 (v1.12)
        onClick={openForm}
        onDoubleClick={(event) => event.stopPropagation()}
        className="relative flex h-full cursor-pointer items-start overflow-hidden rounded border text-ink shadow-stripe-ring [container-type:size]"
        style={{
          background: `linear-gradient(to right, ${stripeColorOf(category)} 0 ${stripe}px, #ffffff ${stripe}px)`,
          borderColor: todo.color ?? THEME2,
        }}
      >
        {/* 여유 있는 칸: 띠 옆 폭 24px × 전체 높이가 완료 영역. 작은 칸: 영역 없이 체크칸만 (D-154) */}
        <label
          onClick={(event) => event.stopPropagation()}
          className={`${showSmallCheckbox ? 'contents' : 'hidden'} shrink-0 cursor-pointer todo-roomy:flex todo-roomy:h-full todo-roomy:w-6 todo-roomy:items-start todo-roomy:justify-center ${compact ? 'todo-roomy:ml-1' : 'todo-roomy:ml-[5px]'}`}
        >
          <input
            type="checkbox"
            aria-label={`${todo.title} 완료`}
            checked={todo.completed}
            onChange={() => void dispatch(setTodoCompleted({ id: todo.id, completed: !todo.completed }))}
            className={`white-area m-0 shrink-0 cursor-pointer accent-tp-primary todo-roomy:ml-0 todo-roomy:mt-[3px] todo-roomy:h-[14px] todo-roomy:w-[14px] ${compact ? 'ml-[6px] mt-[3px] h-[10px] w-[10px]' : 'ml-[9px] mt-[4px] h-[13px] w-[13px]'}`}
          />
        </label>
        <button
          ref={titleRef}
          type="button"
          aria-label={`${todo.title} Todo, ${timeText(todo, clock)}${isMarked ? ', 완료' : ''}`}
          title={todo.title}
          className={`white-area flex h-full min-w-0 flex-1 items-start overflow-hidden ${showSmallCheckbox ? 'pl-1' : compact ? 'pl-[7px]' : 'pl-2'} pr-0.5 pt-0.5 text-left font-semibold todo-roomy:pl-0.5`}
          style={{ fontSize: `${fontSize}px` }}
        >
          <span
            className={`overflow-hidden break-all leading-[1.25] ${todo.completed ? 'text-tp-muted line-through' : ''}`}
            style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lineClampFor(height - GAP * 2, fontSize) }}
          >
            {isMarked && (
              // inline-block: 제목의 취소선이 ✓ 위로 지나가지 않게
              <span aria-hidden="true" className="mr-0.5 inline-block todo-roomy:hidden">
                ✓
              </span>
            )}
            {todo.title}
          </span>
        </button>
      </div>
    </div>
  );
}
