"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from 'react';

import type { Category, Id, LocalDate, Schedule } from '@/types/api';

import DayScheduleList from '../common/DayScheduleList';
import type { DaySchedules } from '../hooks/useDaySchedules';
import { formatDayTitle } from '@utils/date/dateUtils';

interface DateSheetProps {
  date: LocalDate;
  day: DaySchedules;
  categoriesById: Map<Id, Category>;
  onOpenSchedule: (schedule: Schedule) => void;
  onOpenDayPlan: (date: LocalDate) => void;
  /** 빈 날의 [일정 추가] → 그 날짜로 일정 추가 창 (US-30 MO-17) */
  onAddSchedule?: (date: LocalDate) => void;
  onClose: () => void;
  /** 그날 일정 아래 사이드바 섹션 (설정 순서·표시, US-19·21). AppShell이 SidebarSections를 넘긴다 */
  sections?: ReactNode;
  /** [섹션 편집] 중에 보일 편집 행 (SidebarItemsEditor). 없으면 버튼도 없다 */
  editor?: ReactNode;
}

/** 손잡이를 이만큼(px) 아래로 끌면 닫힌다 */
const CLOSE_DRAG_DISTANCE = 60;
/** 손잡이를 이만큼(px) 위로 끌면 끝까지 올린다 (MO-18) */
const EXPAND_DRAG_DISTANCE = 50;
/** 이만큼(px) 넘게 움직이면 누르기가 아니라 끌기로 본다 (뒤따르는 클릭으로 닫지 않음) */
const DRAG_SLOP = 5;

/**
 * DateSheet - 모바일 월간에서 날짜를 누르면 아래에서 올라오는 시트 (MO-01 ③)
 * 그날 일정 목록(빈 날은 안내 + [일정 추가], MO-17) + '하루 계획 보기'(일간, US-08) 아래에 사이드바와 같은 섹션(설정 순서·표시, #394 v1.2.1).
 * [크게 보기]/[작게 보기] 또는 손잡이를 위로 끌면 끝까지 올린다(MO-18). [섹션 편집] 중에도 끝까지 올린 채.
 * 작게 볼 때는 떠 있는 + 버튼이 제목을 덮지 않게 그 폭만큼 오른쪽을 비운다 (#443).
 * 손잡이를 누르거나 아래로 끌면 닫힌다. 끄는 동안 시트가 손가락을 따라 내려오고,
 * 포인터를 붙잡아(setPointerCapture) 손잡이 밖에서 떼도 받는다 (US-06 검수).
 */
export default function DateSheet({ date, day, categoriesById, onOpenSchedule, onOpenDayPlan, onAddSchedule, onClose, sections, editor }: DateSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const isFull = expanded || editing;
  const dragStartY = useRef<number | null>(null);
  const wasDragged = useRef(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  const endDrag = () => {
    dragStartY.current = null;
    setDragOffset(null);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    dragStartY.current = event.clientY;
    wasDragged.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragStartY.current === null) return;
    const distance = event.clientY - dragStartY.current;
    if (Math.abs(distance) > DRAG_SLOP) wasDragged.current = true;
    setDragOffset(Math.max(distance, 0));
  };
  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragStartY.current === null) return;
    const distance = event.clientY - dragStartY.current;
    endDrag();
    if (distance > CLOSE_DRAG_DISTANCE) onClose();
    else if (distance < -EXPAND_DRAG_DISTANCE) setExpanded(true);
  };

  return (
    <section
      aria-label={`${formatDayTitle(date)} 날짜 시트`}
      data-expanded={isFull}
      className={`fixed inset-x-0 bottom-0 z-10 flex ${isFull ? 'h-[96dvh]' : 'h-[46dvh]'} flex-col gap-2 rounded-t-[18px] bg-tp-bg px-3.5 pb-4 pt-2 text-tp-text shadow-[0_-6px_18px_rgba(0,0,0,0.12)] ${
        dragOffset === null ? 'transition-transform' : ''
      }`}
      style={dragOffset === null ? undefined : { transform: `translateY(${dragOffset}px)` }}
    >
      <button
        type="button"
        aria-label="시트 닫기"
        onClick={() => {
          // 끌고 난 뒤 따라오는 클릭은 무시 (끌어서 닫기는 pointerup에서 처리)
          if (wasDragged.current) {
            wasDragged.current = false;
            return;
          }
          onClose();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={endDrag}
        className="flex h-5 w-full shrink-0 touch-none items-center justify-center"
      >
        <span className="h-1 w-10 rounded-full bg-tp-line" />
      </button>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="text-[15px] font-bold">{editing ? '섹션 편집' : formatDayTitle(date)}</h2>
        {!editing && (
          <button type="button" onClick={() => onOpenDayPlan(date)} className="ml-auto text-[13px] font-semibold text-tp-primary">
            하루 계획 보기
          </button>
        )}
        <div className={`flex gap-1.5 ${editing ? 'ml-auto' : ''}`}>
          {!editing && (
            <button type="button" onClick={() => setExpanded((value) => !value)} className="rounded-lg bg-tp-secondary px-2.5 py-1 text-xs font-semibold text-tp-on-secondary">
              {expanded ? '작게 보기' : '크게 보기'}
            </button>
          )}
          {editor && (
            <button type="button" onClick={() => setEditing((value) => !value)} className="rounded-lg bg-tp-secondary px-2.5 py-1 text-xs font-semibold text-tp-on-secondary">
              {editing ? '완료' : '섹션 편집'}
            </button>
          )}
        </div>
      </div>
      <div className={`flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto scroll-pb-16 pb-16 ${isFull ? '' : 'pr-[60px]'}`}>
        {editing ? (
          editor
        ) : (
          <>
            <DayScheduleList date={date} day={day} categoriesById={categoriesById} onOpen={onOpenSchedule} onAdd={onAddSchedule} />
            {sections}
          </>
        )}
      </div>
    </section>
  );
}
