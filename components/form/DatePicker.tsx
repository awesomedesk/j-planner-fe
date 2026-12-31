"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import type { LocalDate } from '@/types/api';
import { useAppSelector } from '@/app/hooks';
import Icon from '@components/icons/LineIcon';
import { buildMonthGrid, weekdayTextClass } from '@components/calendar/utils/calendarUtils';
import { selectWeekStartDay } from '@store/slices/settingsSlice';
import { formatDayTitle, formatMonthTitle, shiftDate, toLocalDate } from '@utils/date/dateUtils';

interface DatePickerProps {
  /** 화면 읽기 이름 ('종료 날짜 선택') */
  label: string;
  value: LocalDate;
  onSelect: (date: LocalDate) => void;
  /** Esc·바깥 누름 → 선택만 닫고 연 버튼으로 초점 (부르는 쪽) */
  onClose: () => void;
}

/**
 * DatePicker - 달력형 날짜 선택 (#369 · 6b94e9a 규칙 v1.4). 빠른 추가 안에 붙는다.
 * 열면 고른 날짜에 초점. ←→ 하루, ↑↓ 일주일, PageUp/PageDown 한 달, Enter로 고른다. Esc는 선택만 닫는다(빠른 추가로 전하지 않음).
 * 주 시작 요일은 설정(SET-01)을 따른다. 날짜는 로컬 `yyyy-mm-dd`로만 다룬다
 */
export default function DatePicker({ label, value, onSelect, onClose }: DatePickerProps) {
  const weekStart = useAppSelector(selectWeekStartDay);
  const [focusDate, setFocusDate] = useState(value);
  const gridRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const today = toLocalDate(new Date());
  const weeks = useMemo(() => buildMonthGrid(focusDate, weekStart, today), [focusDate, weekStart, today]);

  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focusDate}"]`)?.focus();
  }, [focusDate]);

  // 바깥(빠른 추가의 다른 곳 포함)을 누르면 선택만 닫는다.
  // 누르는 순간이 아니라 떼는 순간(또는 취소)에 닫는다: 누르자마자 달력이 닫히면 창이 줄어 누른 버튼(예: 덜 보이던 [저장])이
  // 손가락·포인터 아래에서 움직이고, 뗄 때 다른 곳이 되어 클릭이 사라진다 (#444 PO 재검수 7618661633)
  useEffect(() => {
    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      pressedOutside = !(rootRef.current?.contains(target) || target?.closest?.('[data-date-picker-trigger]'));
    };
    const onPointerEnd = () => {
      if (!pressedOutside) return;
      pressedOutside = false;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerEnd);
    document.addEventListener('pointercancel', onPointerEnd);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerEnd);
      document.removeEventListener('pointercancel', onPointerEnd);
    };
  }, [onClose]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, () => LocalDate> = {
      ArrowLeft: () => shiftDate(focusDate, 'day', -1),
      ArrowRight: () => shiftDate(focusDate, 'day', 1),
      ArrowUp: () => shiftDate(focusDate, 'day', -7),
      ArrowDown: () => shiftDate(focusDate, 'day', 7),
      PageUp: () => shiftDate(focusDate, 'month', -1),
      PageDown: () => shiftDate(focusDate, 'month', 1),
    };
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const next = step[event.key];
    if (!next) return;
    event.preventDefault();
    setFocusDate(next());
  };

  return (
    <div ref={rootRef} role="dialog" aria-label={label} className="rounded-xl border border-tp-line white-area bg-white p-2 text-ink shadow-lg" onKeyDown={handleKeyDown}>
      <div className="mb-1 flex items-center justify-between">
        <button type="button" aria-label="이전 달" onClick={() => setFocusDate(shiftDate(focusDate, 'month', -1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg">
          <Icon name="chevronLeft" size={16} />
        </button>
        <strong aria-live="polite" className="text-sm">
          {formatMonthTitle(focusDate)}
        </strong>
        <button type="button" aria-label="다음 달" onClick={() => setFocusDate(shiftDate(focusDate, 'month', 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg">
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      <div ref={gridRef} className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {weeks[0].days.map((day) => (
          <span key={`w${day.weekday}`} aria-hidden="true" className={`py-1 ${weekdayTextClass(day.weekday) ?? 'text-tp-muted'}`}>
            {'일월화수목금토'[day.weekday]}
          </span>
        ))}
        {weeks.flatMap((week) =>
          week.days.map((day) =>
            day.inMonth ? (
              <button
                key={day.date}
                type="button"
                data-date={day.date}
                tabIndex={day.date === focusDate ? 0 : -1}
                aria-label={formatDayTitle(day.date)}
                aria-pressed={day.date === value}
                aria-current={day.isToday ? 'date' : undefined}
                onClick={() => onSelect(day.date)}
                className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full ${
                  day.date === value ? 'bg-tp-primary font-bold text-tp-on-primary' : day.isToday ? 'font-bold text-tp-primary' : ''
                }`}
              >
                {day.dayOfMonth}
              </button>
            ) : (
              <span key={day.date} aria-hidden="true" />
            )
          )
        )}
      </div>
    </div>
  );
}
