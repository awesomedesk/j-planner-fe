"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';

import type { Category, LocalDate, Schedule, Todo } from '@/types/api';
import ThemeButton from '@components/button/ThemeButton';
import DiscardConfirm from '@components/dialog/DiscardConfirm';
import CategorySelect from '@components/form/CategorySelect';
import DatePicker from '@components/form/DatePicker';
import Switch from '@components/form/Switch';
import TimeSelect from '@components/form/TimeSelect';
import { FieldError } from '@components/form/FormParts';
import { errorProps, useFirstErrorFocus } from '@components/form/useFirstErrorFocus';
import { INPUT_CLASS } from '@components/form/formStyles';
import Icon from '@components/icons/LineIcon';
import type { TodoFormValues } from '@components/todo/utils/todoFormUtils';

import { formatDayTitle, shiftDate, todayInSeoul } from '@utils/date/dateUtils';
import { placePopover, type Rect } from '@utils/dom/placement';
import { useLatest } from '@utils/hooks/useLatest';
import { useClockText } from '@utils/hooks/useTimeFormat';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';

import { useQuickAddTodo } from '../hooks/useQuickAddTodo';
import { useScheduleForm } from '../hooks/useScheduleForm';
import { changeEndTime, chooseEndDate, endDayOffsetLabel, moveStart, quickAddRangeError, type QuickAddRange } from '../utils/quickAddDates';
import { changeTodoEnd, quickAddTodoError, todoTimesOf } from '../utils/quickAddTodo';
import { TITLE_MAX_LENGTH, type ScheduleFormErrors, type ScheduleFormValues } from '../utils/scheduleFormUtils';

/** 임시 블록에 보여 줄 값 (D-017) */
export interface QuickAddPreview {
  title: string;
  startDate: LocalDate;
  startTime: string;
  endDate: LocalDate;
  endTime: string;
  /** Todo 탭에서만. date = 월간에서 날짜 칸 테두리만, none = 시간이 없어 시간표에 그리지 않음. 없으면 점선 (D-167) */
  mark?: 'date' | 'none';
}

/** '자세히 입력'으로 Todo 창에 넘기는 값. initial은 열었을 때의 값 (달라졌을 때만 작성 취소를 묻는다) */
export interface QuickAddTodoDetail {
  initial: TodoFormValues;
  draft: TodoFormValues;
}

export interface QuickAddScheduleProps {
  /** PC·태블릿: 누른 시간 옆 팝업(PC-03) / 모바일: 아래 시트(MO-12) */
  variant: 'popover' | 'sheet';
  /** 누른 날 (시작 날짜의 처음 값. 날짜 버튼으로 바꿀 수 있다, #369) */
  date: LocalDate;
  /** 누른 칸 시작 `HH:mm` (30분 단위, D-053) */
  startTime: string;
  /** 길이 (분). 없으면 1시간. PC에서 끌어 만들면 그 길이 (D-053) */
  durationMinutes?: number;
  /** 임시 블록 손잡이·몸통을 끌어 바꾼 시간 (바뀔 때마다 시간 칸에 넣는다, D-053) */
  times?: Pick<ScheduleFormValues, 'startDate' | 'startTime' | 'endDate' | 'endTime'> | null;
  /** 월간에서 열었는지: Todo는 시간 없이 시작하고 점선 대신 날짜만 표시한다 (D-167) */
  isFromMonth?: boolean;
  /** 누른 칸 자리 (팝업이 가리지 않게) */
  anchor?: Rect;
  categories: Category[];
  onClose: () => void;
  onSaved: (schedule: Schedule) => void;
  onTodoSaved: (todo: Todo) => void;
  /** '자세히 입력' → 쓴 값을 일정 입력 창으로 */
  onOpenDetail: (values: ScheduleFormValues) => void;
  /** Todo 탭의 '자세히 입력' → Todo 입력 창으로 */
  onOpenTodoDetail: (detail: QuickAddTodoDetail) => void;
  onPreviewChange: (preview: QuickAddPreview) => void;
  /** 입력한 것이 있는지 (다른 빈 시간을 누를 때 확인용, D-053 Q7) */
  onDirtyChange?: (isDirty: boolean) => void;
  /** 모바일 시트의 실제 높이 (임시 블록을 그 위로 올릴 때, 날짜 선택이 열린 동안은 알리지 않는다) */
  onSheetHeightChange?: (height: number) => void;
}

/** 크기 (화면기획서 PC-03 · MO-12) */
export const QUICK_ADD_POPOVER_WIDTH = 340;
/** 모바일 시트가 가리는 높이의 처음 값 (잰 높이가 오기 전). 시트는 내용만큼 크고 최대 85dvh에서 본문이 스크롤 (#369) */
export const QUICK_ADD_SHEET_HEIGHT = 360;
const POPOVER_HEIGHT_ESTIMATE = 300;
const RANGE_ERROR_ID = 'quick-add-range-error';
const TIME_ERROR_ID = 'quick-add-time-error';
/** 좁은 자리라 시계 아이콘은 숨긴다 (눌러서 바로 입력) */

/** 보는 해와 다른 날짜는 연도를 붙인다 (v1.4): `9월 25일 (금)` / `2027년 1월 1일 (금)` */
const dateLabel = (date: LocalDate, today: LocalDate) => (date.slice(0, 4) === today.slice(0, 4) ? '' : `${Number(date.slice(0, 4))}년 `) + formatDayTitle(date);

/** 입력값 → Todo 창과 같은 모양. 만드는 것은 하루 Todo 한 건 (D-167) */
const toTodoValues = ({ title, categoryId }: ScheduleFormValues, range: QuickAddRange, hasTime: boolean): TodoFormValues => {
  const { date, startTime, endTime } = todoTimesOf(range);
  return { title, type: 'DAY', startDate: date, endDate: date, hasTime, startTime, endTime, categoryId, color: null };
};

const usePopoverStyle = (variant: QuickAddScheduleProps['variant'], anchor: Rect | undefined, onHeight?: (height: number) => void) => {
  const onHeightRef = useLatest(onHeight);
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(POPOVER_HEIGHT_ESTIMATE);
  // 날짜 선택 열고 닫기(v1.4)·시간 오류·저장 실패 안내로 높이가 바뀐다 → 바뀔 때마다 다시 재서 저장 줄까지 화면 안에 둔다 (#444)
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const measured = element.offsetHeight || entry?.contentRect.height;
      if (!measured) return;
      setHeight(measured);
      onHeightRef.current?.(measured);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeightRef]);

  if (variant === 'sheet' || !anchor) return { ref, style: variant === 'sheet' ? { maxHeight: '85dvh' } : undefined };
  const bounds = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  // 낮은 화면에서 안내 + 날짜 선택으로 화면보다 길어지면 화면 높이까지만 두고 팝업 안에서 스크롤한다 (#444 820×600)
  const maxHeight = bounds.bottom - bounds.top;
  const { left, top } = placePopover(anchor, bounds, { width: QUICK_ADD_POPOVER_WIDTH, height: Math.min(height, maxHeight) });
  const style: CSSProperties = { left: `${left}px`, top: `${top}px`, width: QUICK_ADD_POPOVER_WIDTH, maxHeight: `${maxHeight}px`, overflowY: 'auto' };
  return { ref, style };
};

/**
 * QuickAddSchedule - 빈 시간을 눌러 일정·Todo 빠르게 추가 (US-10, D-017 · D-021 · D-167)
 * - 제목·시작/종료 날짜와 시각·카테고리만, 나머지는 '자세히 입력'. 날짜는 버튼 → 달력형 선택 (D-112·123, #369 v1.4)
 * - 저장 전까지 시간표에 점선 임시 블록 (onPreviewChange로 알려 준다)
 * - 바깥·Esc·닫기·취소: 입력한 것이 없으면 바로 닫고, 있으면 "작성을 취소할까요?" (D-037)
 * - 저장을 눌렀는데 입력이 잘못됐으면 맨 위 오류 칸으로 (US-44, #543)
 * - Todo 탭: 하루 Todo 한 건. 일정과 같은 시작·종료를 그날 24:00까지 잘라 보여 주기만 하므로 돌아오면 그대로다 (quickAddTodo)
 */
export default function QuickAddSchedule({
  variant,
  date,
  startTime,
  durationMinutes,
  times,
  isFromMonth = false,
  anchor,
  categories,
  onClose,
  onSaved,
  onTodoSaved,
  onOpenDetail,
  onOpenTodoDetail,
  onPreviewChange,
  onDirtyChange,
  onSheetHeightChange,
}: QuickAddScheduleProps) {
  const [target] = useState(() => ({ mode: 'create' as const, baseDate: date, startTime, durationMinutes }));
  const form = useScheduleForm({ target, onSaved });
  const { values } = form;
  const [kind, setKind] = useState<'schedule' | 'todo'>('schedule');
  const isTodo = kind === 'todo';
  /** Todo의 '시간 지정' (D-167: 시간표에서 열면 켬, 월간에서 열면 끔) */
  const [hasTime, setHasTime] = useState(!isFromMonth);
  const clock = useClockText();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const isSheet = variant === 'sheet';
  /** 종료 날짜를 직접 골랐는가 (D-112: 고른 날짜는 덮어쓰지 않음) */
  const [endDateManual, setEndDateManual] = useState(false);
  /** 열린 날짜 선택 (시작/종료) */
  const [picker, setPicker] = useState<'start' | 'end' | null>(null);
  const { ref: panelRef, style } = usePopoverStyle(variant, anchor, isSheet && !picker ? onSheetHeightChange : undefined);
  const today = todayInSeoul();
  const range: QuickAddRange = { startDate: values.startDate, startTime: values.startTime, endDate: values.endDate, endTime: values.endTime, endDateManual };
  const applyRange = (next: QuickAddRange) => {
    setEndDateManual(next.endDateManual);
    form.setTimes({ startDate: next.startDate, startTime: next.startTime, endDate: next.endDate, endTime: next.endTime });
    (['startDate', 'endDate', 'startTime', 'endTime'] as const).forEach(todo.clearError);
  };
  const todoTimes = todoTimesOf(range);
  const todoValues = toTodoValues(values, range, hasTime);
  /** 열었을 때의 값 */
  const [initialTodoValues] = useState(todoValues);
  const todo = useQuickAddTodo({ values: todoValues, onSaved: onTodoSaved });
  const errors: ScheduleFormErrors = isTodo ? todo.errors : form.errors;
  const formError = isTodo ? todo.formError : form.formError;
  const isSubmitting = form.isSubmitting || todo.isSubmitting;
  const formRef = useFirstErrorFocus(form.failedCount + todo.failedCount);
  /** 탭을 바꾼 것만으로는 작성한 내용이 아니다 (D-167). 시간 지정은 Todo 탭에서만 바꾼 내용 */
  const isTimeToggled = isTodo && hasTime === isFromMonth;
  useUnsavedWarning(isTimeToggled);
  const isDirty = form.isDirty || isTimeToggled;
  const rangeError = isTodo ? (hasTime ? quickAddTodoError(range) : null) : quickAddRangeError(range);
  /** 서버가 알린 시작·종료 오류 */
  const serverTimeError = errors.startTime ?? errors.endTime ?? errors.endDate;
  const endErrorId = rangeError ? RANGE_ERROR_ID : TIME_ERROR_ID;
  const isEndInvalid = Boolean(rangeError || errors.endTime || errors.endDate);
  const offset = endDayOffsetLabel(values.startDate, values.endDate);
  const closePicker = useCallback(() => {
    const which = picker;
    setPicker(null);
    // 초점이 달력 안(Esc·날짜 고르기)이거나 갈 곳이 없을 때만 날짜 버튼으로 돌린다. 바깥 칸·버튼을 눌러 닫았으면 그 자리에 둔다 (#444)
    const active = document.activeElement;
    const inPicker = !!active?.closest('[role=dialog][aria-label$="날짜 선택"]');
    if (which && (inPicker || !active || active === document.body)) {
      panelRef.current?.querySelector<HTMLElement>(`[data-date-picker-trigger="${which}"]`)?.focus();
    }
  }, [picker, panelRef]);

  const requestClose = useCallback(() => {
    if (isDirty) setIsConfirmOpen(true);
    else onClose();
  }, [isDirty, onClose]);

  const changeKind = (next: 'schedule' | 'todo') => {
    if (isSubmitting) return;
    setPicker(null);
    setKind(next);
  };

  useEffect(() => {
    titleInputRef.current?.focus();
  }, []);

  const { setTimes } = form;
  useEffect(() => {
    if (times) setTimes(times);
  }, [times, setTimes]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [onDirtyChange, isDirty]);

  /**
   * 바깥 누르기: 그 아래가 시간표 빈 칸이면 그 칸을 누른 것으로 넘긴다 (다른 빈 시간 → 팝업 옮기기, D-053 Q7).
   * 블록의 띠·여백(#527)이나 그 밖이면 닫기 요청. Todo 체크칸은 그대로 완료로 넘긴다
   */
  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (picker) {
      closePicker();
      return;
    }
    const backdrop = event.currentTarget;
    backdrop.style.pointerEvents = 'none';
    const below = document.elementFromPoint?.(event.clientX, event.clientY) ?? null;
    backdrop.style.pointerEvents = '';
    const slot = below?.closest('[data-quick-add-slot]');
    if (slot && (below?.matches('input') || !below?.closest('button, a, [data-block]'))) {
      below?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: event.clientX, clientY: event.clientY }));
      return;
    }
    requestClose();
  };

  // 날짜 선택을 열면 (팝업이 화면 높이로 잘려 스크롤될 때도) 달력 전체가 보이게 (#444 820×600)
  useEffect(() => {
    if (!picker) return;
    panelRef.current?.querySelector<HTMLElement>('[role=dialog]')?.scrollIntoView?.({ block: 'nearest' });
  }, [picker, panelRef]);

  useEffect(() => {
    const mark = !isTodo ? null : isFromMonth ? ('date' as const) : hasTime ? null : ('none' as const);
    const startDate = values.startDate;
    // Todo는 그날 24:00까지만 그린다
    const isCut = isTodo && values.endDate > startDate;
    onPreviewChange({
      title: values.title,
      startDate,
      startTime: values.startTime,
      endDate: isCut ? shiftDate(startDate, 'day', 1) : values.endDate,
      endTime: isCut ? '00:00' : values.endTime,
      ...(mark && { mark }),
    });
  }, [onPreviewChange, isTodo, isFromMonth, hasTime, values.title, values.startDate, values.startTime, values.endDate, values.endTime]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (isConfirmOpen) setIsConfirmOpen(false);
      else requestClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isConfirmOpen, requestClose]);

  const startTimeSelect = (
    <TimeSelect label="시작 시간" value={values.startTime} onChange={(time) => applyRange(moveStart(range, values.startDate, time))} invalid={Boolean(errors.startTime)} errorId={TIME_ERROR_ID} />
  );
  const datePicker = picker && (
    <DatePicker
      label={isTodo ? '날짜 선택' : picker === 'start' ? '시작 날짜 선택' : '종료 날짜 선택'}
      value={picker === 'start' ? values.startDate : values.endDate}
      onClose={closePicker}
      onSelect={(picked) => {
        applyRange(picker === 'start' ? moveStart(range, picked, values.startTime) : chooseEndDate(range, picked));
        closePicker();
      }}
    />
  );
  const shortenedNote =
    isTodo && hasTime && todoTimes.isShortened
      ? `Todo는 그날 안에 끝나요. 종료를 ${dateLabel(values.startDate, today)} 24:00으로 줄였어요. (일정 종료: ${dateLabel(values.endDate, today)} ${clock(values.endTime)})`
      : '';
  const todoHint = !hasTime
    ? `${isFromMonth ? '월간 달력' : '시간표'}에는 보이지 않고 그날 Todo 목록에 담겨요.`
    : todoTimes.endTime === '00:00' && !todoTimes.isShortened
      ? `종료 ${clock('00:00')}은 이날 24:00이에요.`
      : null;

  return (
    <>
      {/* 바깥 누르기 = 닫기 요청 (빈 시간이면 그 칸으로 옮기기). 투명해서 시간표가 그대로 보이고, 임시 블록은 이 위에 있어 끌 수 있다 */}
      <div data-testid="quick-add-backdrop" className="fixed inset-0 z-40" aria-hidden="true" onClick={handleBackdropClick} />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="빠른 추가"
        data-variant={variant}
        style={style}
        className={
          isSheet
            ? 'fixed inset-x-0 bottom-0 z-50 flex flex-col overflow-y-auto rounded-t-[18px] white-area bg-white px-4 pb-4 pt-2 text-ink shadow-[0_-8px_24px_rgba(0,0,0,0.15)]'
            : 'fixed z-50 flex flex-col rounded-[14px] white-area bg-white p-4 text-ink shadow-2xl'
        }
        {...(isSheet ? { 'data-swipe-ignore': true } : {})}
      >
        {isSheet && <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-tp-line" aria-hidden="true" />}
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-baseline gap-2 text-[15px] font-bold">
            빠른 추가
          </h2>
          <button type="button" onClick={requestClose} aria-label="닫기" className="inline-flex h-8 w-8 items-center justify-center rounded-md">
            <Icon name="close" size={18} />
          </button>
        </div>

        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void (isTodo ? todo.submit() : form.handleSubmit());
          }}
        >
          {/* 일정 / Todo. 저장하는 동안에는 바꾸지 않는다 (요청은 한 번만) */}
          <div role="group" aria-label="종류" className="flex gap-0.5 rounded-[10px] border border-tp-line bg-tp-panel p-[3px] text-[13px]">
            <KindButton isPicked={!isTodo} isLocked={isSubmitting} onClick={() => changeKind('schedule')}>
              일정
            </KindButton>
            <KindButton isPicked={isTodo} isLocked={isSubmitting} onClick={() => changeKind('todo')}>
              Todo
            </KindButton>
          </div>

          <div className="flex flex-col gap-1">
            <input
              ref={titleInputRef}
              type="text"
              aria-label="제목"
              placeholder="제목"
              value={values.title}
              maxLength={TITLE_MAX_LENGTH}
              onChange={(e) => {
                form.setField('title', e.target.value);
                todo.clearError('title');
              }}
              {...errorProps('quick-add-title-error', errors.title)}
              className={INPUT_CLASS}
            />
            <FieldError id="quick-add-title-error" message={errors.title} />
          </div>

          <div role="group" aria-label="일시" className="flex flex-col gap-2 text-sm">
            {isTodo ? (
              // Todo: 날짜 → 시간 지정 → (켠 때만) 시작·종료 (D-167, v1.14)
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-8 shrink-0 font-semibold">날짜</span>
                  <DateButton
                    which="start"
                    label={`날짜 ${dateLabel(values.startDate, today)}`}
                    text={dateLabel(values.startDate, today)}
                    describedBy={errors.startDate || errors.endDate ? TIME_ERROR_ID : undefined}
                    invalid={Boolean(errors.startDate || errors.endDate)}
                    expanded={picker === 'start'}
                    onClick={() => setPicker(picker === 'start' ? null : 'start')}
                  />
                </div>
                {datePicker}
                <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 font-semibold">
                  <Switch
                    checked={hasTime}
                    onChange={(event) => {
                      setHasTime(event.target.checked);
                      todo.clearError('hasTime');
                    }}
                  />
                  시간 지정
                </label>
                {hasTime && (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="w-8 shrink-0 font-semibold">시작</span>
                      {startTimeSelect}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="w-8 shrink-0 font-semibold">종료</span>
                      <TimeSelect label="종료 시간" value={todoTimes.endTime} onChange={(time) => applyRange(changeTodoEnd(range, time))} invalid={isEndInvalid} errorId={endErrorId} />
                    </div>
                  </>
                )}
                {todoHint && <p className="break-keep text-[13px] text-tp-muted">{todoHint}</p>}
              </>
            ) : (
              // 일정: 시작·종료 두 줄 [날짜 ▾] [시각]. 종료 날짜가 다르면 '다음 날'/'n일 뒤' (D-112·123, v1.4)
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-8 shrink-0 font-semibold">시작</span>
                  <DateButton
                    which="start"
                    label={`시작 날짜 ${dateLabel(values.startDate, today)}`}
                    text={dateLabel(values.startDate, today)}
                    expanded={picker === 'start'}
                    onClick={() => setPicker(picker === 'start' ? null : 'start')}
                  />
                  {startTimeSelect}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-8 shrink-0 font-semibold">종료</span>
                  <DateButton
                    which="end"
                    label={`종료 날짜 ${dateLabel(values.endDate, today)}${offset ? `, ${offset}` : ''}`}
                    text={dateLabel(values.endDate, today)}
                    badge={offset}
                    describedBy={isEndInvalid ? endErrorId : undefined}
                    invalid={Boolean(rangeError || errors.endDate)}
                    expanded={picker === 'end'}
                    onClick={() => setPicker(picker === 'end' ? null : 'end')}
                  />
                  <TimeSelect label="종료 시간" value={values.endTime} onChange={(time) => applyRange(changeEndTime(range, time))} invalid={isEndInvalid} errorId={endErrorId} />
                </div>
                {datePicker}
              </>
            )}
            {/* 늘 그려 두어야 탭을 바꿀 때 화면 읽기가 읽는다 */}
            <p role="status" className="break-keep rounded-lg bg-tp-secondary px-2.5 py-2 text-[13px] text-tp-on-secondary empty:-mt-2 empty:p-0">
              {shortenedNote}
            </p>
            {rangeError && (
              <p id={RANGE_ERROR_ID} role="alert" className="text-xs font-semibold text-tp-danger">
                {rangeError}
              </p>
            )}
            <FieldError id={TIME_ERROR_ID} message={serverTimeError} />
          </div>
          <div className="flex flex-col gap-1">
            <CategorySelect
              ariaLabel="카테고리"
              categories={categories}
              value={values.categoryId}
              onChange={(categoryId) => {
                form.setField('categoryId', categoryId);
                todo.clearError('categoryId');
              }}
              error={errors.categoryId}
              errorId="quick-add-category-error"
            />
            <FieldError id="quick-add-category-error" message={errors.categoryId} />
          </div>

          {formError && (
            <p role="alert" className="whitespace-pre-line text-sm text-tp-danger">
              {formError}
            </p>
          )}

          {/* 모바일 시트: 저장 줄은 아래에 붙어 늘 보인다 (#369, 작은 높이·키보드에서도) */}
          <div className={`mt-1 flex flex-wrap items-center justify-between gap-2 ${isSheet ? 'sticky -bottom-4 -mx-4 -mb-4 border-t border-tp-line white-area bg-white px-4 pb-4 pt-2' : ''}`}>
            <button type="button" onClick={() => (isTodo ? onOpenTodoDetail({ initial: initialTodoValues, draft: todoValues }) : onOpenDetail(values))} className="text-[13px] font-semibold text-tp-primary underline-offset-2 hover:underline">
              자세히 입력
            </button>
            <div className="ml-auto flex gap-2">
              {!isSheet && (
                <ThemeButton size="md" onClick={requestClose}>
                  취소
                </ThemeButton>
              )}
              <ThemeButton
                data-save-button
                size="md"
                variant="primary"
                type="submit"
                disabled={isSubmitting || Boolean(rangeError)}
                aria-describedby={rangeError ? RANGE_ERROR_ID : undefined}
              >
                저장
              </ThemeButton>
            </div>
          </div>
        </form>
      </div>

      {isConfirmOpen && <DiscardConfirm onKeepEditing={() => setIsConfirmOpen(false)} onDiscard={onClose} />}
    </>
  );
}

/** 일정 / Todo 고르기. 잠긴 동안에도 초점이 남게 aria-disabled */
function KindButton({ isPicked, isLocked, onClick, children }: { isPicked: boolean; isLocked: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={isPicked}
      aria-disabled={isLocked}
      onClick={onClick}
      className={`min-h-10 flex-1 rounded-[7px] ${isPicked ? 'bg-tp-primary font-semibold text-tp-on-primary' : 'font-medium text-tp-text'}`}
    >
      {children}
    </button>
  );
}

interface DateButtonProps {
  which: 'start' | 'end';
  label: string;
  text: string;
  badge?: string | null;
  invalid?: boolean;
  /** 버튼에는 aria-invalid를 쓸 수 없어 오류 문장을 설명으로 잇는다 (테두리는 data-invalid) */
  describedBy?: string;
  expanded: boolean;
  onClick: () => void;
}

/** 날짜 버튼: 날짜(+다음 날 표식) ▾ → 날짜 선택 (v1.4) */
function DateButton({ which, label, text, badge = null, invalid = false, describedBy, expanded, onClick }: DateButtonProps) {
  return (
    <button
      type="button"
      data-date-picker-trigger={which}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-describedby={describedBy}
      data-invalid={invalid || undefined}
      onClick={onClick}
      className="inline-flex h-10 min-w-0 items-center gap-1 rounded-lg border border-tp-field-line white-area bg-white px-2 text-sm text-ink data-[invalid]:border-danger"
    >
      <span className="truncate">{text}</span>
      {badge && <span className="shrink-0 rounded bg-tp-secondary px-1 text-[11px] font-semibold text-tp-on-secondary">{badge}</span>}
      <Icon name="chevronDown" size={14} className="shrink-0 text-tp-muted" />
    </button>
  );
}
