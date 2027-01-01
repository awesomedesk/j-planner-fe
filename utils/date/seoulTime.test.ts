import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { initialScrollTarget, nowLineMinutes } from '@components/calendar/utils/timetableUtils';
import { monthQuickAddTimes } from '@components/calendar/utils/monthQuickAdd';
import { createEmptyFormValues } from '@components/schedule/utils/scheduleFormUtils';
import { createEmptyTodoValues } from '@components/todo/utils/todoFormUtils';
import { formatMemoDate } from '@components/memo/utils/memoUtils';
import { makeStore } from '@store/store';

import { formatSeoulClock, nextTopOfHour, todayInSeoul } from './dateUtils';

/** '오늘'과 지금 시각은 기기 시간대와 상관없이 한국 시간 (D-165, #545) */
const SAVED_TZ = process.env.TZ;
describe.each(['America/New_York', 'Asia/Seoul', 'Pacific/Kiritimati'])('기기 시간대 %s', (zone) => {
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    process.env.TZ = SAVED_TZ;
  });
  // 한국 2027-01-08 00:30 = 뉴욕 1월 7일 10:30
  const now = new Date('2027-01-07T15:30:00Z');

  it('시간대가 실제로 바뀌었다', () => {
    expect(new Intl.DateTimeFormat('en-US').resolvedOptions().timeZone).toBe(zone);
  });
  it('오늘 날짜·시각·다음 정각', () => {
    expect(todayInSeoul(now)).toBe('2027-01-08');
    expect(todayInSeoul(new Date('2027-01-07T14:59:59Z'))).toBe('2027-01-07');
    expect(formatSeoulClock(now)).toBe('00:30');
    expect(nextTopOfHour(now)).toBe(1);
    expect(nextTopOfHour(new Date('2027-01-07T15:00:00Z'))).toBe(0);
    expect(nextTopOfHour(new Date('2027-01-07T14:30:00Z'))).toBe(24);
  });
  it('현재 시각 선과 시간표 처음 위치', () => {
    expect(nowLineMinutes(now, { startHour: 0, endHour: 24 })).toBe(30);
    expect(initialScrollTarget([], [], now)).toEqual({ minutes: 30, align: 'center' });
  });
  it('새 일정·Todo·월간 빠른 추가의 기본 시각', () => {
    expect(createEmptyFormValues('2027-01-08', undefined, now)).toMatchObject({ startDate: '2027-01-08', startTime: '01:00', endTime: '02:00' });
    expect(createEmptyTodoValues('2027-01-08', now)).toMatchObject({ startDate: '2027-01-08', startTime: '01:00' });
    expect(monthQuickAddTimes(now).startTime).toBe('01:00');
    expect(monthQuickAddTimes(new Date('2027-01-07T14:30:00Z'))).toEqual({ startTime: '23:00', durationMinutes: 59 });
  });
  it('메모 날짜의 올해도 한국 기준', () => {
    expect(formatMemoDate('2027-01-01T00:10:00', new Date('2026-12-31T15:20:00Z'))).toBe('1/1');
  });
  it('달력을 처음 열 때의 날짜', () => {
    const { viewDate, selectedDate } = makeStore().getState().calendar;
    expect([viewDate, selectedDate]).toEqual([todayInSeoul(), todayInSeoul()]);
  });
});
