import { describe, expect, it } from 'vitest';

import { RANGE_ERROR } from './scheduleFormUtils';
import { changeEndTime, chooseEndDate, endDayOffsetLabel, moveStart, quickAddRangeError, type QuickAddRange } from './quickAddDates';

const range = (overrides: Partial<QuickAddRange> = {}): QuickAddRange => ({
  startDate: '2026-11-14',
  startTime: '23:00',
  endDate: '2026-11-14',
  endTime: '23:59',
  endDateManual: false,
  ...overrides,
});

describe('빠른 추가 시작·종료 날짜 맞추기 (D-112·123, #369 · 6b94e9a v1.4)', () => {
  it('종료 날짜를 직접 안 골랐으면, 종료 시각이 시작보다 이르면 다음 날 · 다시 늦추면 같은 날', () => {
    const next = changeEndTime(range(), '00:30');
    expect(next).toMatchObject({ endDate: '2026-11-15', endTime: '00:30' });
    expect(changeEndTime(next, '23:30')).toMatchObject({ endDate: '2026-11-14', endTime: '23:30' });
  });

  it('자동 상태에서 같은 시각은 24시간으로 바꾸지 않는다 (같은 날 → 오류)', () => {
    const same = changeEndTime(range(), '23:00');
    expect(same.endDate).toBe('2026-11-14');
    expect(quickAddRangeError(same)).toBe(RANGE_ERROR.same);
  });

  it('직접 고른 종료 날짜는 종료 시각을 바꿔도 그대로', () => {
    const picked = chooseEndDate(range(), '2026-11-15');
    expect(picked.endDateManual).toBe(true);
    expect(changeEndTime(picked, '23:30')).toMatchObject({ endDate: '2026-11-15', endTime: '23:30' });
  });

  it('직접 고른 다음 날 같은 시각(24시간)은 허용', () => {
    expect(quickAddRangeError(chooseEndDate(changeEndTime(range(), '23:00'), '2026-11-15'))).toBeNull();
  });

  it('종료가 시작보다 이르면 오류 (덮어쓰지 않음)', () => {
    const early = chooseEndDate(range({ endTime: '22:00' }), '2026-11-14');
    expect(early.endDate).toBe('2026-11-14');
    expect(quickAddRangeError(early)).toBe(RANGE_ERROR.earlier);
  });

  it('시작을 바꾸면 길이를 유지하며 종료도 따라간다 — 자정·월말·연말 넘김', () => {
    expect(moveStart(range({ endDate: '2026-11-15', endTime: '00:30' }), '2026-11-14', '23:30')).toMatchObject({ endDate: '2026-11-15', endTime: '01:00' });
    expect(moveStart(range(), '2026-11-30', '23:30')).toMatchObject({ startDate: '2026-11-30', endDate: '2026-12-01', endTime: '00:29' });
    expect(moveStart(range({ endTime: '23:59' }), '2026-12-31', '23:10')).toMatchObject({ endDate: '2027-01-01', endTime: '00:09' });
    expect(moveStart(range({ startTime: '10:00', endTime: '11:00' }), '2026-12-05', '10:00')).toMatchObject({ endDate: '2026-12-05', endTime: '11:00' });
  });

  it("종료 날짜 표식: 하루 뒤 '다음 날', 이틀 이상 'n일 뒤', 같은 날은 없음", () => {
    expect(endDayOffsetLabel('2026-11-14', '2026-11-15')).toBe('다음 날');
    expect(endDayOffsetLabel('2026-11-14', '2026-11-17')).toBe('3일 뒤');
    expect(endDayOffsetLabel('2026-11-14', '2026-11-14')).toBeNull();
    expect(endDayOffsetLabel('2026-12-31', '2027-01-01')).toBe('다음 날');
  });
});
