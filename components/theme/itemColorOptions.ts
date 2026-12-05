import type { HexColor } from '@/types/api';

/**
 * 항목(일정·Todo·카테고리)에서 고를 수 있는 색 (화면기획서 OV-01 ③, OV-04 색 점)
 * 일정·Todo는 이 밖에 '선택 안 함'(null → 테마 Theme2, D-030)이 있다.
 */
export const ITEM_COLOR_OPTIONS: readonly HexColor[] = [
  '#2F62A8',
  '#A6323F',
  '#2F7A4B',
  '#8A5A00',
  '#5B5F97',
  '#3F3F3F',
];

/** 색 이름 (화면 읽기·색 상태 문장, #368 v1.5). 색만으로 선택을 알리지 않게 이름을 함께 쓴다 */
export const ITEM_COLOR_NAMES: Readonly<Record<string, string>> = {
  '#2F62A8': '파랑',
  '#A6323F': '빨강',
  '#2F7A4B': '초록',
  '#8A5A00': '황토',
  '#5B5F97': '보라',
  '#3F3F3F': '회색',
};

export const itemColorName = (color: HexColor) => ITEM_COLOR_NAMES[color.toUpperCase()] ?? color;
