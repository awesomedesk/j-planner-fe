import type { LocalDate } from '@/types/api';

import { shiftDate } from '@utils/date/dateUtils';

import type { QuickAddRange } from './quickAddDates';
import { RANGE_ERROR } from './scheduleFormUtils';

/**
 * 빠른 추가의 일정 ↔ Todo 시각 (D-167, #549)
 * 두 탭은 시작·종료(QuickAddRange) 하나를 같이 쓴다. Todo 탭은 그것을 그날 24:00까지 잘라 보여 주기만 하므로,
 * 고치지 않고 '일정'으로 돌아오면 원래 종료가, 시작·날짜만 고치면(moveStart) 원래 길이가 그대로다.
 */
export interface QuickAddTodoTimes {
  date: LocalDate;
  startTime: string;
  /** `00:00`은 그날 24:00 (Todo 창과 같다) */
  endTime: string;
  /** 일정의 종료가 자정을 넘어 24:00으로 줄였는지 → 줄였다고 알린다 */
  isShortened: boolean;
}

const MIDNIGHT = '00:00';

export const todoTimesOf = ({ startDate, startTime, endDate, endTime }: QuickAddRange): QuickAddTodoTimes => {
  const isShortened = endDate > startDate && !(endTime === MIDNIGHT && endDate === shiftDate(startDate, 'day', 1));
  return { date: startDate, startTime, endTime: isShortened ? MIDNIGHT : endTime, isShortened };
};

/** Todo에서 종료 시각을 고침. 늘 시작한 날 안에서 끝나고(24:00 = 다음 날 00:00), 시작보다 일러도 다음 날로 넘기지 않는다 */
export const changeTodoEnd = (range: QuickAddRange, endTime: string): QuickAddRange => ({
  ...range,
  endDate: endTime === MIDNIGHT ? shiftDate(range.startDate, 'day', 1) : range.startDate,
  endTime,
  endDateManual: false,
});

/** 종료 ≤ 시작이면 오류 문장 (일정과 같은 문장) */
export const quickAddTodoError = (range: QuickAddRange): string | null => {
  const { startTime, endTime } = todoTimesOf(range);
  if (endTime === MIDNIGHT || endTime > startTime) return null;
  return endTime === startTime ? RANGE_ERROR.same : RANGE_ERROR.earlier;
};
