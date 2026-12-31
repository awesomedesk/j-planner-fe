import { addDays, endOfMonth, endOfWeek, getISOWeek, startOfMonth, startOfWeek } from 'date-fns';

import type { Category, LocalDate, Schedule } from '@/types/api';
import { getCategoryStripeColor } from '@components/category/utils/categoryUtils';

import { fromLocalDate, toLocalDate, weekStartsOn, type WeekStartDay } from '@utils/date/dateUtils';

/**
 * 달력 공통 계산 (US-06~08). 날짜는 `YYYY-MM-DD` 문자열로 다루고,
 * 일정의 날짜·시간은 서버가 준 문자열 그대로 비교한다 (시간대 변환 없음, D-040).
 */


export interface CalendarDay {
  date: LocalDate;
  dayOfMonth: number;
  /** 0 = 일요일 … 6 = 토요일 */
  weekday: number;
  /** 보고 있는 달의 날짜인가 (앞뒤 달은 흐리게) */
  inMonth: boolean;
  isToday: boolean;
}

export interface CalendarWeek {
  /** 주차 (CAL-05). 국제 표준(ISO 8601) 주차, 그 줄 월요일 기준 (D-041) */
  weekNumber: number;
  days: CalendarDay[];
}

/**
 * 달력 한 줄(주)의 주차 — 월간 주차 열과 PC 주간 머리가 같이 쓴다 (CAL-05, D-041·130)
 * 국제 표준(ISO 8601) 주차, 주 시작이 일요일이어도 그 줄 월요일 기준 (일요일 시작이면 둘째 칸)
 * @param rowStart 그 줄의 첫 날짜 (설정한 주 시작 요일)
 */
export const rowWeekNumber = (rowStart: LocalDate | Date): number => {
  const start = typeof rowStart === 'string' ? fromLocalDate(rowStart) : rowStart;
  return getISOWeek(addDays(start, (8 - start.getDay()) % 7));
};

/**
 * 월간 달력 칸 (첫 칸 ~ 마지막 칸, 4~6주)
 * @param anchor 보고 있는 달의 아무 날짜
 */
export const buildMonthGrid = (anchor: LocalDate, weekStart: WeekStartDay, today: LocalDate): CalendarWeek[] => {
  const options = { weekStartsOn: weekStartsOn(weekStart) } as const;
  const anchorDate = fromLocalDate(anchor);
  const month = anchorDate.getMonth();
  const first = startOfWeek(startOfMonth(anchorDate), options);
  const last = endOfWeek(endOfMonth(anchorDate), options);

  const weeks: CalendarWeek[] = [];
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(cursor, i);
      const date = toLocalDate(day);
      return { date, dayOfMonth: day.getDate(), weekday: day.getDay(), inMonth: day.getMonth() === month, isToday: date === today };
    });
    weeks.push({ weekNumber: rowWeekNumber(cursor), days });
  }
  return weeks;
};

/** 달력에 보이는 기간 → 일정 조회 from·to */
export const getGridRange = (weeks: CalendarWeek[]) => ({
  from: weeks[0].days[0].date,
  to: weeks[weeks.length - 1].days[6].date,
});

/** 요일 머리글 (주 시작 요일 순서) */
export const getWeekdayLabels = (weekStart: WeekStartDay) => {
  const labels = ['일', '월', '화', '수', '목', '금', '토'].map((label, weekday) => ({ label, weekday }));
  return weekStart === 'MON' ? [...labels.slice(1), labels[0]] : labels;
};


// ---------------------------------------------------------------- 일정 배치

export const startDateOf = (schedule: Schedule) => schedule.start.slice(0, 10);

/**
 * 일정이 표시되는 마지막 날
 * 종료가 다음 날 00:00 정각이면 그날에는 보이지 않는다 (예: 22:00~24:00은 하루짜리)
 */
export const lastDateOf = (schedule: Schedule) => {
  const endDate = schedule.end.slice(0, 10);
  const endsAtMidnight = !schedule.allDay && schedule.end.slice(11, 19) === '00:00:00' && endDate > startDateOf(schedule);
  return endsAtMidnight ? toLocalDate(addDays(fromLocalDate(endDate), -1)) : endDate;
};

export const isMultiDay = (schedule: Schedule) => lastDateOf(schedule) > startDateOf(schedule);

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (from: LocalDate, to: LocalDate) => Math.round((fromLocalDate(to).getTime() - fromLocalDate(from).getTime()) / DAY_MS);

/** 여러 날 일정에서 그날이 몇째 날인지 (일간 종일 줄 '(2/3일)', D-052 보완). 하루짜리면 null */
export const multiDayProgress = (schedule: Schedule, date: LocalDate) => {
  if (!isMultiDay(schedule)) return null;
  const start = startDateOf(schedule);
  return { nth: daysBetween(start, date) + 1, total: daysBetween(start, lastDateOf(schedule)) + 1 };
};

export const occursOn = (schedule: Schedule, date: LocalDate) => startDateOf(schedule) <= date && date <= lastDateOf(schedule);

/**
 * 그날 칸에 보일 일정과 순서
 * 종일·여러 날 일정 먼저, 그다음 시작 시각 순, 같으면 제목 순
 */
export const schedulesOn = (schedules: Schedule[], date: LocalDate) =>
  schedules
    .filter((s) => occursOn(s, date))
    .sort((a, b) => {
      const aLong = a.allDay || isMultiDay(a);
      const bLong = b.allDay || isMultiDay(b);
      if (aLong !== bLong) return aLong ? -1 : 1;
      return a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'ko');
    });

/** 막대 앞 시각 (`19:00`). 종일 일정이거나 시작한 날이 아니면 없음 */
export const barTimeLabel = (schedule: Schedule, date: LocalDate) =>
  schedule.allDay || startDateOf(schedule) !== date ? null : schedule.start.slice(11, 16);

/** 목록용 시간 글자: `10:00`, `종일`, 여러 날이면 시작 날이 아닌 날은 `계속` */
export const listTimeLabel = (schedule: Schedule, date: LocalDate) => {
  if (schedule.allDay) return '종일';
  return startDateOf(schedule) === date ? schedule.start.slice(11, 16) : '계속';
};

/**
 * 막대 몸통 색에 맞는 글자색 (D-019: 흰색/검은색 자동)
 * 색이 없으면(null) 테마 Theme2 바탕의 글자색
 */
export const DARK_TEXT = '#26301F'; // tailwind 'ink'와 같은 색
export const LIGHT_TEXT = '#FFFFFF';
/** Theme2 바탕 위 글자: 진한 글자, 회색 테마만 검정 (D-150) */
const ON_THEME2 = 'var(--tp-on-theme2)';
export const readableTextColor = (hex: string | null) => {
  if (!hex) return ON_THEME2;
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  const brightness = (r * 299 + g * 587 + b * 114) / 1000 / 255;
  return brightness > 0.6 ? DARK_TEXT : LIGHT_TEXT;
};

/** 요일 글자색 class (일요일 빨강, 토요일 파랑). 평일은 null → 화면의 기본 색 */
const WEEKDAY_TEXT_CLASS: Record<number, string> = { 0: 'text-sunday', 6: 'text-saturday' };
export const weekdayTextClass = (weekday: number): string | null => WEEKDAY_TEXT_CLASS[weekday] ?? null;

// ---------------------------------------------------------------- 블록 색

/** 색을 고르지 않은 일정의 몸통·미지정 띠 = 테마의 Theme2 (D-030, D-037) */
const THEME2 = 'var(--tp-theme2)';

/** 왼쪽 띠 색: 카테고리 색 (미지정·못 찾은 카테고리는 Theme2) */
export const stripeColorOf = (category: Category | null | undefined) => (category ? getCategoryStripeColor(category) : THEME2);

/** 일정 막대·블록 배경: 왼쪽 5px 카테고리 띠 + 몸통(일정 색, 없으면 Theme2) (D-019) */
export const blockBackground = (category: Category | null | undefined, color: string | null) =>
  `linear-gradient(to right, ${stripeColorOf(category)} 0 5px, ${color ?? THEME2} 5px)`;
