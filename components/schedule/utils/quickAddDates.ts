import type { LocalDate } from '@/types/api';

import { daysBetween, shiftDate } from '@utils/date/dateUtils';

import { RANGE_ERROR, fromMinutes, toMinutes } from './scheduleFormUtils';

/**
 * 빠른 추가의 시작·종료 날짜 맞추기 (D-112·123, #369 · 승인 6b94e9a 규칙 v1.4).
 * 날짜는 로컬 `yyyy-mm-dd` 문자열로만 계산한다 (브라우저 UTC 변환으로 하루 밀리지 않게).
 */
export interface QuickAddRange {
  startDate: LocalDate;
  startTime: string;
  endDate: LocalDate;
  endTime: string;
  /** 사용자가 종료 날짜를 직접 골랐는가 — 고른 날짜는 덮어쓰지 않는다 */
  endDateManual: boolean;
}

const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** 시작을 바꾸면 지금 길이(양수일 때)를 유지하며 종료도 따라간다 — 자정·월말·연말을 날짜로 넘긴다 (D-037) */
export const moveStart = (range: QuickAddRange, startDate: LocalDate, startTime: string): QuickAddRange => {
  const length = toMinutes(range.endDate, range.endTime) - toMinutes(range.startDate, range.startTime);
  if (length <= 0) return { ...range, startDate, startTime };
  const end = fromMinutes(toMinutes(startDate, startTime) + length);
  return { ...range, startDate, startTime, endDate: end.date, endTime: end.time };
};

/** 종료 시각: 종료 날짜를 직접 안 골랐으면 시작보다 이르면 다음 날, 아니면 같은 날 (같은 시각은 같은 날 → 오류) */
export const changeEndTime = (range: QuickAddRange, endTime: string): QuickAddRange => {
  if (range.endDateManual) return { ...range, endTime };
  const endDate = clockMinutes(endTime) < clockMinutes(range.startTime) ? shiftDate(range.startDate, 'day', 1) : range.startDate;
  return { ...range, endTime, endDate };
};

/** 종료 날짜를 직접 고름 — 이후 종료 시각을 바꿔도 그대로 */
export const chooseEndDate = (range: QuickAddRange, endDate: LocalDate): QuickAddRange => ({ ...range, endDate, endDateManual: true });

/** 종료 ≤ 시작이면 오류 문장. 직접 고른 다음 날 같은 시각(24시간)은 허용 */
export const quickAddRangeError = (range: QuickAddRange): string | null => {
  const gap = toMinutes(range.endDate, range.endTime) - toMinutes(range.startDate, range.startTime);
  if (gap === 0) return RANGE_ERROR.same;
  if (gap < 0) return RANGE_ERROR.earlier;
  return null;
};

/** 종료 날짜 버튼 안 표식: 하루 뒤 '다음 날', 이틀 이상 'n일 뒤' (D-123) */
export const endDayOffsetLabel = (startDate: LocalDate, endDate: LocalDate): string | null => {
  const days = daysBetween(startDate, endDate);
  if (days === 1) return '다음 날';
  if (days > 1) return `${days}일 뒤`;
  return null;
};
