import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { LocalDate } from '@/types/api';
import type { CalendarViewMode, CategoryFilter, MobileDayTabKey } from '@/types/calendar';

import { accountRecovered } from './authSlice';

import { shiftDate, todayInSeoul, type DateStepUnit } from '@utils/date/dateUtils';

/**
 * 달력 보기 상태 (US-06~09)
 * - viewDate: 보고 있는 날짜(달·주·일의 기준). 날짜 이동은 US-09
 * - selectedDate: 고른 날짜 (사이드바·날짜 시트 기준, 기본 오늘, D-015)
 * - 켜 둔 화면에서 날이 바뀔 때 (D-165): 화면을 처음 열었거나 '오늘'을 누른 상태(isFollowingToday)면 새 오늘로 옮기고,
 *   날짜를 직접 골랐거나 기간을 넘겼으면 그대로 둔다
 */

interface CalendarState {
  viewMode: CalendarViewMode;
  viewDate: LocalDate;
  selectedDate: LocalDate;
  /** 지금 화면 자료가 기준으로 삼은 오늘 (한국 날짜) */
  knownToday: LocalDate;
  isFollowingToday: boolean;
  /** 1 늘면 일정·Todo·D-Day·일기 표시를 지금 보이는 기간으로 한 번씩 다시 받는다 (날이 바뀌었을 때, '오늘'을 눌렀을 때, 원래 회원으로 돌아왔을 때) */
  dataRevision: number;
  /**
   * 시간표(주간·일간)에서 보던 시간 = 맨 위에 보이는 시각 (00:00부터의 분)
   * 시간표 화면끼리 바꿀 때는 그대로, 월간으로 가거나 월간에서 들어오면 null → 처음 위치 규칙 (D-046)
   */
  timetableTopMinutes: number | null;
  /** '오늘'을 누를 때마다 1씩 늘어난다 → 시간표가 처음 위치 규칙으로 다시 자리 잡는다 */
  timetableScrollReset: number;
  /** 카테고리 필터 (US-11). 월·주·일 공통, 보기를 바꿔도 그대로. 새로 고치면 전체로 */
  categoryFilter: CategoryFilter;
  /** 모바일 일간에서 고른 탭 (D-049). 일간을 떠나거나 날짜를 두 번 눌러 들어오면 시간표로 */
  mobileDayTab: MobileDayTabKey;
}

/** 보기별 한 번 넘김 폭 (US-09, D-025): 3일은 3일씩(D-128, 보이는 3일을 한 묶음으로), 목록은 한 주씩 (US-29) */
const STEP: Record<CalendarViewMode, { unit: DateStepUnit; size: number }> = {
  MONTH: { unit: 'month', size: 1 },
  WEEK: { unit: 'week', size: 1 },
  THREE_DAY: { unit: 'day', size: 3 },
  DAY: { unit: 'day', size: 1 },
  LIST: { unit: 'week', size: 1 },
};

/** 시간표가 없는 보기 — 들르면 보던 시간을 잊는다 (D-046) */
const isTimetableless = (mode: CalendarViewMode) => mode === 'MONTH' || mode === 'LIST';

/** store를 만들 때의 오늘로 시작한다 (테스트에서 시각을 고정할 수 있게 함수로) */
const initialState = (): CalendarState => {
  const today = todayInSeoul();
  return {
    viewMode: 'MONTH', // 첫 화면 = 월간 (D-009). 설정의 처음 화면은 US-27
    viewDate: today,
    selectedDate: today,
    knownToday: today,
    isFollowingToday: true,
    dataRevision: 0,
    timetableTopMinutes: null,
    timetableScrollReset: 0,
    categoryFilter: null,
    mobileDayTab: 'TIMETABLE',
  };
};

const calendarSlice = createSlice({
  name: 'calendar',
  initialState,
  reducers: {
    /** 보기 전환: 고른 날짜가 들어 있는 달·주·날을 본다 (US-07). 3일은 고른 날짜가 맨 왼쪽 (처음엔 오늘, D-025) */
    setViewMode(state, action: PayloadAction<CalendarViewMode>) {
      if (isTimetableless(state.viewMode) || isTimetableless(action.payload)) state.timetableTopMinutes = null;
      if (action.payload !== 'DAY') state.mobileDayTab = 'TIMETABLE';
      state.viewMode = action.payload;
      state.viewDate = state.selectedDate;
    },
    selectDate(state, action: PayloadAction<LocalDate>) {
      state.selectedDate = action.payload;
      state.isFollowingToday = false;
    },
    /** 날짜를 두 번 눌렀을 때: 그날 일간으로 (D-015) */
    openDayView(state, action: PayloadAction<LocalDate>) {
      if (isTimetableless(state.viewMode)) state.timetableTopMinutes = null;
      state.mobileDayTab = 'TIMETABLE';
      state.selectedDate = action.payload;
      state.viewDate = action.payload;
      state.viewMode = 'DAY';
      state.isFollowingToday = false;
    },
    /** 모바일 ≡ 메뉴에서 오늘 일간으로: 날짜를 고른 것이 아니라서 오늘을 따라간다 (D-165) */
    followToday(state) {
      state.isFollowingToday = true;
    },
    /** 날이 바뀐 것을 알았을 때 (D-165). canMove = 쓰는 중이 아님. 시간표에서 보던 시간은 그대로 */
    dayChanged(state, action: PayloadAction<{ today: LocalDate; canMove: boolean }>) {
      const { today, canMove } = action.payload;
      state.knownToday = today;
      state.dataRevision += 1;
      if (!canMove) state.isFollowingToday = false;
      if (!state.isFollowingToday) return;
      state.viewDate = today;
      state.selectedDate = today;
    },
    /**
     * ‹ › · 스와이프: 보기 단위만큼 옮긴다 (월간 한 달, 주간·목록 한 주, 3일은 3일, 일간 하루)
     * 고른 날짜도 같이 옮겨서 사이드바가 따라가고, 다음 보기 전환이 옛 날짜로 돌아가지 않게 한다.
     * 시간표에서 보던 시간은 그대로 (D-046 ②)
     */
    moveView(state, action: PayloadAction<number>) {
      const { unit, size } = STEP[state.viewMode];
      state.viewDate = shiftDate(state.viewDate, unit, action.payload * size);
      state.selectedDate = shiftDate(state.selectedDate, unit, action.payload * size);
      state.isFollowingToday = false;
    },
    /** '오늘': 오늘로 돌아오고, 시간표는 처음 위치 규칙으로 다시 (현재 시각 가운데). 이미 오늘이어도 자료를 다시 받는다 (D-165) */
    goToday(state, action: PayloadAction<LocalDate>) {
      state.viewDate = action.payload;
      state.selectedDate = action.payload;
      state.knownToday = action.payload;
      state.isFollowingToday = true;
      state.dataRevision += 1;
      state.timetableTopMinutes = null;
      state.timetableScrollReset += 1;
    },
    /** 시간표를 스크롤할 때 보던 시간을 기억 (D-046 ②) */
    setTimetableTopMinutes(state, action: PayloadAction<number>) {
      state.timetableTopMinutes = action.payload;
    },
    setCategoryFilter(state, action: PayloadAction<CategoryFilter>) {
      state.categoryFilter = action.payload;
    },
    setMobileDayTab(state, action: PayloadAction<MobileDayTabKey>) {
      state.mobileDayTab = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(accountRecovered, (state) => {
      state.dataRevision += 1;
    });
  },
});

export const { setViewMode, selectDate, openDayView, moveView, goToday, followToday, dayChanged, setTimetableTopMinutes, setCategoryFilter, setMobileDayTab } = calendarSlice.actions;

export const selectViewMode = (state: { calendar: CalendarState }) => state.calendar.viewMode;
export const selectViewDate = (state: { calendar: CalendarState }) => state.calendar.viewDate;
export const selectSelectedDate = (state: { calendar: CalendarState }) => state.calendar.selectedDate;

export const selectKnownToday = (state: { calendar: CalendarState }) => state.calendar.knownToday;
/** 자료를 다시 받는 신호. 받는 훅의 effect 조건에 넣는다 (D-165) */
export const selectDataRevision = (state: { calendar: CalendarState }) => state.calendar.dataRevision;

export const selectCategoryFilter = (state: { calendar: CalendarState }) => state.calendar.categoryFilter;
export const selectMobileDayTab = (state: { calendar: CalendarState }) => state.calendar.mobileDayTab;
export default calendarSlice.reducer;
export const selectTimetableScrollReset = (state: { calendar: CalendarState }) => state.calendar.timetableScrollReset;
