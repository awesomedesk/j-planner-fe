import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeStore } from '@store/store';

import {
  goToday,
  moveView,
  openDayView,
  selectCategoryFilter,
  selectMobileDayTab,
  setMobileDayTab,
  selectDate,
  setCategoryFilter,
  setTimetableTopMinutes,
  setViewMode,
} from './calendarSlice';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0));
});
afterEach(() => vi.useRealTimers());

describe('달력 상태', () => {
  it('처음: 월간(D-009), 오늘 기준', () => {
    expect(makeStore().getState().calendar).toEqual({
      viewMode: 'MONTH',
      viewDate: '2026-09-25',
      selectedDate: '2026-09-25',
      knownToday: '2026-09-25', // 켜 둔 화면의 날 바뀜 (D-165)
      isFollowingToday: true,
      dataRevision: 0,
      timetableTopMinutes: null,
      timetableScrollReset: 0,
      categoryFilter: null, // 처음엔 전체 (US-11)
      mobileDayTab: 'TIMETABLE', // 모바일 일간 탭 (D-049)
    });
  });

  it('날짜를 고르면 선택만 바뀌고 보고 있는 달은 그대로', () => {
    const store = makeStore();
    store.dispatch(selectDate('2026-10-02'));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-09-25', selectedDate: '2026-10-02' });
  });

  it('보기를 바꾸면 고른 날짜가 들어 있는 주·날을 본다 (US-07)', () => {
    const store = makeStore();
    store.dispatch(selectDate('2026-10-02'));
    store.dispatch(setViewMode('WEEK'));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'WEEK', viewDate: '2026-10-02' });
  });

  it('두 번 누르면 그날 일간 (D-015)', () => {
    const store = makeStore();
    store.dispatch(openDayView('2026-09-30'));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: '2026-09-30', selectedDate: '2026-09-30' });
  });
});

describe('시간표 보던 시간 (D-046 ②)', () => {
  const inWeek = (minutes: number) => {
    const store = makeStore();
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(setTimetableTopMinutes(minutes));
    return store;
  };

  it('주 → 일로 바꿔도 보던 시간은 그대로', () => {
    const store = inWeek(480);
    store.dispatch(setViewMode('DAY'));
    expect(store.getState().calendar.timetableTopMinutes).toBe(480);
  });

  it('주간 머리글 두 번 눌러 일간으로 가도 그대로', () => {
    const store = inWeek(480);
    store.dispatch(openDayView('2026-09-23'));
    expect(store.getState().calendar.timetableTopMinutes).toBe(480);
  });

  it('월간으로 가면 잊는다 → 다음에 들어오면 처음 위치 규칙', () => {
    const store = inWeek(480);
    store.dispatch(setViewMode('MONTH'));
    expect(store.getState().calendar.timetableTopMinutes).toBeNull();
  });

  it('월간에서 두 번 눌러 일간으로 오면 처음 위치 규칙', () => {
    const store = makeStore();
    store.dispatch(setTimetableTopMinutes(480)); // 월간에서는 의미 없음
    store.dispatch(openDayView('2026-09-23'));
    expect(store.getState().calendar.timetableTopMinutes).toBeNull();
  });
});

describe('날짜 이동 (US-09)', () => {
  it('월간 ‹ ›: 한 달씩, 고른 날짜도 같이 (다음 보기 전환이 엉뚱한 달로 가지 않게)', () => {
    const store = makeStore();
    store.dispatch(moveView(1));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-10-25', selectedDate: '2026-10-25' });
    store.dispatch(moveView(-1));
    store.dispatch(moveView(-1));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-08-25', selectedDate: '2026-08-25' });
  });

  it('주간은 한 주, 일간은 하루', () => {
    const store = makeStore();
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(moveView(1));
    expect(store.getState().calendar.viewDate).toBe('2026-10-02');
    store.dispatch(setViewMode('DAY'));
    store.dispatch(moveView(-1));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-10-01', selectedDate: '2026-10-01' });
  });

  it('‹ ›로 옮겨도 시간표에서 보던 시간은 그대로 (D-046 ②)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(setTimetableTopMinutes(480));
    store.dispatch(moveView(1));
    expect(store.getState().calendar.timetableTopMinutes).toBe(480);
  });

  it("'오늘': 오늘로 돌아오고, 시간표는 처음 위치 규칙으로 다시 (현재 시각 가운데)", () => {
    const store = makeStore();
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(moveView(3));
    store.dispatch(setTimetableTopMinutes(480));
    store.dispatch(goToday('2026-09-25'));
    expect(store.getState().calendar).toMatchObject({
      viewDate: '2026-09-25',
      selectedDate: '2026-09-25',
      timetableTopMinutes: null,
      timetableScrollReset: 1,
    });
  });
});

describe('카테고리 필터 (US-11)', () => {
  it('보기를 바꾸거나 날짜를 옮겨도 그대로 (월·주·일 같은 자리, D-015)', () => {
    const store = makeStore();
    store.dispatch(setCategoryFilter([2, 3]));
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(moveView(1));
    expect(selectCategoryFilter(store.getState())).toEqual([2, 3]);
    store.dispatch(setCategoryFilter(null));
    expect(selectCategoryFilter(store.getState())).toBeNull();
  });
});

describe('모바일 일간 탭 (D-049, US-25 연결 지점)', () => {
  it('고른 탭은 날짜를 옮겨도 그대로', () => {
    const store = makeStore();
    store.dispatch(setViewMode('DAY'));
    store.dispatch(setMobileDayTab('MEMO'));
    store.dispatch(moveView(1));
    expect(selectMobileDayTab(store.getState())).toBe('MEMO');
  });
  it('일간을 떠나거나 날짜를 두 번 눌러 일간에 들어오면 시간표로', () => {
    const store = makeStore();
    store.dispatch(setViewMode('DAY'));
    store.dispatch(setMobileDayTab('MEMO'));
    store.dispatch(setViewMode('WEEK'));
    expect(selectMobileDayTab(store.getState())).toBe('TIMETABLE');
    store.dispatch(setMobileDayTab('MEMO'));
    store.dispatch(openDayView('2026-09-26'));
    expect(selectMobileDayTab(store.getState())).toBe('TIMETABLE');
  });
});

describe('모바일 3일·목록 보기 (US-29, D-025 · MO-19·20)', () => {
  it('3일로 바꾸면 고른 날짜가 맨 왼쪽 (처음엔 오늘)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('THREE_DAY'));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'THREE_DAY', viewDate: '2026-09-25', selectedDate: '2026-09-25' });
  });

  it('3일은 넘길 때 3일씩 (D-128: 12/5~7 → 다음 12/8~10, 이전 12/2~4)', () => {
    vi.setSystemTime(new Date(2026, 11, 5, 10, 0));
    const store = makeStore();
    store.dispatch(setViewMode('THREE_DAY'));
    store.dispatch(moveView(1));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-12-08', selectedDate: '2026-12-08' });
    store.dispatch(moveView(-1));
    store.dispatch(moveView(-1));
    expect(store.getState().calendar).toMatchObject({ viewDate: '2026-12-02', selectedDate: '2026-12-02' });
  });

  it('3일 넘김은 월말·연말을 날짜로 넘는다 (11/29~12/1 → 12/2~4, 12/30~1/1 → 2027-01-02~04, 거꾸로도)', () => {
    vi.setSystemTime(new Date(2026, 10, 29, 10, 0));
    const store = makeStore();
    store.dispatch(setViewMode('THREE_DAY'));
    store.dispatch(moveView(1));
    expect(store.getState().calendar.viewDate).toBe('2026-12-02');
    store.dispatch(moveView(-1));
    store.dispatch(moveView(-1));
    expect(store.getState().calendar.viewDate).toBe('2026-11-26');
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    const yearEnd = makeStore();
    yearEnd.dispatch(setViewMode('THREE_DAY'));
    yearEnd.dispatch(moveView(1));
    expect(yearEnd.getState().calendar.viewDate).toBe('2027-01-02');
    yearEnd.dispatch(moveView(-1));
    yearEnd.dispatch(moveView(-1));
    expect(yearEnd.getState().calendar.viewDate).toBe('2026-12-27');
  });

  it("3일에서 [오늘]은 오늘을 맨 왼쪽으로 (D-128)", () => {
    vi.setSystemTime(new Date(2026, 11, 5, 10, 0));
    const store = makeStore();
    store.dispatch(setViewMode('THREE_DAY'));
    store.dispatch(moveView(2));
    store.dispatch(goToday('2026-12-05'));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'THREE_DAY', viewDate: '2026-12-05', selectedDate: '2026-12-05' });
  });

  it('일간은 그대로 하루씩, 주간·목록은 한 주씩 (3일만 바뀜)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('DAY'));
    store.dispatch(moveView(1));
    expect(store.getState().calendar.viewDate).toBe('2026-09-26');
  });

  it('목록은 한 주씩', () => {
    const store = makeStore();
    store.dispatch(setViewMode('LIST'));
    store.dispatch(moveView(1));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'LIST', viewDate: '2026-10-02', selectedDate: '2026-10-02' });
  });

  it('3일도 시간표라서 주·일과 오가면 보던 시간을 지킨다 (D-046 ②)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('WEEK'));
    store.dispatch(setTimetableTopMinutes(480));
    store.dispatch(setViewMode('THREE_DAY'));
    expect(store.getState().calendar.timetableTopMinutes).toBe(480);
    store.dispatch(setViewMode('DAY'));
    expect(store.getState().calendar.timetableTopMinutes).toBe(480);
  });

  it('목록은 시간표가 아니라서 들르면 보던 시간을 잊는다 (월간과 같게)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('THREE_DAY'));
    store.dispatch(setTimetableTopMinutes(480));
    store.dispatch(setViewMode('LIST'));
    expect(store.getState().calendar.timetableTopMinutes).toBeNull();
  });

  it('3일·목록에서 날짜를 두 번 눌러 일간으로 (D-015)', () => {
    const store = makeStore();
    store.dispatch(setViewMode('LIST'));
    store.dispatch(openDayView('2026-09-23'));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: '2026-09-23' });
  });
});
