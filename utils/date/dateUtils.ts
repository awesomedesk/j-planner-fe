import { addDays, addMonths, addWeeks, differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { ko } from 'date-fns/locale';

import type { LocalDate } from '@/types/api';

/**
 * 날짜 기본 도구 — 화면·저장소 어디서나 쓴다
 * 날짜는 `YYYY-MM-DD` 문자열(LocalDate)로 다루고, 서버가 준 날짜·시간 문자열은 시간대 변환 없이 쓴다 (D-040).
 */

/** 주 시작 요일 (설정 weekStartDay, 기본 일요일 D-024). 설정 연결은 US-26 */
export type WeekStartDay = 'SUN' | 'MON';
export const DEFAULT_WEEK_START: WeekStartDay = 'SUN';

/** date-fns의 weekStartsOn 값 (0 = 일요일, 1 = 월요일) */
export const weekStartsOn = (weekStart: WeekStartDay): 0 | 1 => (weekStart === 'MON' ? 1 : 0);

export const toLocalDate = (date: Date): LocalDate => format(date, 'yyyy-MM-dd');
export const fromLocalDate = (value: LocalDate): Date => parseISO(value);

/** 날짜 이동 단위 (월간 한 달, 주간 한 주, 일간 하루 — US-09) */
export type DateStepUnit = 'month' | 'week' | 'day';

const ADD: Record<DateStepUnit, (date: Date, amount: number) => Date> = { month: addMonths, week: addWeeks, day: addDays };

/** 날짜를 단위만큼 옮긴다. 한 달씩 옮길 때 없는 날은 그달 마지막 날 (1/31 → 2/28) */
export const shiftDate = (date: LocalDate, unit: DateStepUnit, step: number): LocalDate =>
  toLocalDate(ADD[unit](fromLocalDate(date), step));

/** 두 날짜 사이 날 수 (to - from) */
export const daysBetween = (from: LocalDate, to: LocalDate) => differenceInCalendarDays(fromLocalDate(to), fromLocalDate(from));

/** 그 날이 들어 있는 주 (주 시작 요일 기준 7일, D-041) */
export const weekRangeOf = (date: LocalDate, weekStart: WeekStartDay) => {
  const first = startOfWeek(fromLocalDate(date), { weekStartsOn: weekStartsOn(weekStart) });
  return { from: toLocalDate(first), to: toLocalDate(addDays(first, 6)) };
};

/** 그 날이 들어 있는 달 (1일 ~ 말일) */
export const monthRangeOf = (date: LocalDate) => {
  const day = fromLocalDate(date);
  return { from: toLocalDate(startOfMonth(day)), to: toLocalDate(endOfMonth(day)) };
};

/** `2026년 9월` (월간 헤더) */
export const formatMonthTitle = (date: LocalDate) => format(fromLocalDate(date), 'yyyy년 M월');
/** `9월 25일 (금)` (일간 헤더, 사이드바·시트 머리) */
export const formatDayTitle = (date: LocalDate) => format(fromLocalDate(date), 'M월 d일 (EEE)', { locale: ko });
/** `9/24 (목)` — 좁은 자리용 날짜 (빠른 추가 PC-03) */
export const formatShortDay = (date: LocalDate) => format(fromLocalDate(date), 'M/d (EEE)', { locale: ko });

/**
 * 한국 시각 (D-165): '오늘'과 현재 시각 선, 새 항목의 기본 날짜·시각은 기기 시간대와 상관없이 한국 기준이다.
 * 한국은 서머타임이 없어 늘 UTC+9. 돌려준 값은 UTC 읽기(getUTC…)로만 쓴다
 */
const toSeoul = (now: Date) => new Date(now.getTime() + 9 * 60 * 60_000);
/** 한국의 오늘 날짜. 달력 날짜 계산용 Date(fromLocalDate)에는 쓰지 않는다 → toLocalDate */
export const todayInSeoul = (now: Date = new Date()): LocalDate => toSeoul(now).toISOString().slice(0, 10);
/** 한국 시각 00:00부터의 분 (0~1439) */
export const minutesInSeoul = (now: Date) => {
  const seoul = toSeoul(now);
  return seoul.getUTCHours() * 60 + seoul.getUTCMinutes();
};
/** 한국 시각 `14:30` (현재 시각 선) */
export const formatSeoulClock = (now: Date) => toSeoul(now).toISOString().slice(11, 16);

/** 기기 시각 `14:30` (점검 안내의 끝 시각) */
export const formatClock = (date: Date) => format(date, 'HH:mm');

/**
 * 한국 시각으로 '지금 이후 가장 가까운 정각' (D-037·165). 정각이면 그 시각. 14:17 → 15:00
 * @returns 시(0~24). 24면 다음 날 00:00
 */
export const nextTopOfHour = (now: Date) => {
  const isExactHour = now.getTime() % (60 * 60_000) === 0;
  const hour = toSeoul(now).getUTCHours();
  return isExactHour ? hour : hour + 1;
};

/** 시간 표시 형식 (설정 SET-03, 08 §9 timeFormat) */
export type TimeFormat = '24H' | '12H';

/**
 * `HH:mm` → 화면 시각 (US-26, #396 v1.3.1). 24시간은 그대로, 12시간은 `오후 1:00`·`오전 12:30`.
 * 시각 모양이 아닌 글자(`종일`·`계속`)는 그대로 돌려준다
 */
export const formatTimeOfDay = (text: string, timeFormat: TimeFormat): string => {
  if (timeFormat === '24H' || !/^\d{2}:\d{2}$/.test(text)) return text;
  const hour = Number(text.slice(0, 2)) % 24;
  return `${hour < 12 ? '오전' : '오후'} ${((hour + 11) % 12) + 1}:${text.slice(3, 5)}`;
};

/**
 * 시간표 왼쪽 눈금 글자. compact = 30px 모바일 주간·3일 눈금:
 * 24시간은 `13`, 12시간은 숫자만(`1`) 쓰고 0시·12시 줄에만 `오전 12`·`오후 12` (v1.3.1)
 */
export const formatHourLabel = (hour: number, timeFormat: TimeFormat, compact: boolean): string => {
  if (!compact) return formatTimeOfDay(`${String(hour).padStart(2, '0')}:00`, timeFormat);
  if (timeFormat === '24H') return String(hour);
  const twelve = ((hour + 11) % 12) + 1;
  if (hour === 0) return `오전 ${twelve}`;
  if (hour === 12) return `오후 ${twelve}`;
  return String(twelve);
};
