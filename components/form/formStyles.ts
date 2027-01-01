import type { TimeFormat } from '@utils/date/dateUtils';

/** 입력 칸 공통 모양 (일정·Todo 입력 창 OV-01·02, 빠른 추가 PC-03 · MO-12) */
export const INPUT_CLASS =
  'w-full rounded-lg border border-tp-field-line white-area bg-white px-3 py-2.5 text-sm text-ink outline-none focus:ring-2 focus:ring-inset focus:ring-tp-field-focus disabled:opacity-60';

/**
 * 시작·종료처럼 둘씩 놓는 칸 (D-168): 나란히 두되 320px·글자 200%처럼 날짜·시각 숫자가 잘릴 폭이면 세로로 쌓는다.
 * 기준 폭은 글자 크기(rem)를 따라 커진다
 */
export const PAIR_ROW_CLASS = 'flex flex-wrap gap-3';
export const PAIR_COLUMN_CLASS = 'flex min-w-0 flex-1 basis-[9.5rem] flex-col gap-1.5';
/** 시각이 든 칸: 12시간은 [오전/오후][시][분]이 한 줄에 들어가는 폭부터 나란히 */
export const timeColumnClass = (timeFormat: TimeFormat) =>
  `flex min-w-0 flex-1 flex-col gap-1.5 ${timeFormat === '12H' ? 'basis-[10.4rem]' : 'basis-[8.5rem]'}`;
