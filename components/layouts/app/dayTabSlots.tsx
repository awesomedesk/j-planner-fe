import type { ReactNode } from 'react';

import type { LocalDate, Schedule } from '@/types/api';
import type { SidebarItemType } from '@/types/calendar';
import DayAgendaList from '@components/calendar/common/DayAgendaList';
import DdayTab from '@components/dday/DdayTab';
import DiaryTab from '@components/diary/DiaryTab';
import MemoTab from '@components/memo/MemoTab';
import TodoBox from '@components/todo/box/TodoBox';

/**
 * 모바일 일간 탭 내용 (D-049, US-25 연결 지점)
 * - render: 탭 내용. addRequestKey는 + 버튼을 누를 때마다 1씩 늘어난다 (directAddLabel이 있을 때).
 *   openSchedule은 일정 수정 창 열기 (US-17 그날 일정 목록), addScheduleOn은 그 날짜로 일정 추가 창 (D-168)
 * - directAddLabel: 있으면 이 탭에서는 + 가 추가 메뉴 대신 바로 이 동작 (예: 메모 탭 '새 메모', D-055)
 * 여기 꽂은 탭만 탭 줄에서 눌린다. 탭별 스와이프·필터·< >는 sidebarItems의 dayTabBehavior
 */
export interface DayTabSlot {
  render: (context: { date: LocalDate; addRequestKey: number; openSchedule: (schedule: Schedule) => void; addScheduleOn: (date: LocalDate) => void }) => ReactNode;
  directAddLabel?: string;
}

type DayTabSlots = Partial<Record<SidebarItemType, DayTabSlot>>;

/** 기능을 만들 때 여기에 한 줄씩 꽂는다 (Todo M2, D-Day·일기·메모 M3) */
const DAY_TAB_SLOTS: DayTabSlots = {
  TODO: {
    render: ({ date, openSchedule, addScheduleOn }) => (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-pb-24 pb-24">
        <div className="rounded-xl border border-tp-line bg-tp-panel p-3">
          <TodoBox date={date} />
        </div>
        {/* 그날 일정 목록 (US-17, D-022 · MO-10 ③) */}
        <DayAgendaList date={date} onOpenSchedule={openSchedule} onAddSchedule={addScheduleOn} />
      </div>
    ),
  },
  // D-Day 탭: 날짜와 상관없는 전체 목록 (MO-13, D-049). + 는 추가 메뉴 그대로
  DDAY: { render: () => <DdayTab /> },
  // 일기 탭: 머리 줄 < >로 날짜 이동 (MO-11, D-049). 쓰던 중 떠나면 작성 취소 확인 (LeaveGuard)
  DIARY: { render: ({ date }) => <DiaryTab date={date} /> },
  MEMO: { render: ({ addRequestKey }) => <MemoTab newMemoRequestKey={addRequestKey} />, directAddLabel: '새 메모' },
};

let override: DayTabSlots | null = null;
/** 테스트에서만: 가짜 탭 내용으로 연결 지점을 확인한다 (null이면 원래대로) */
export const setDayTabSlotsForTest = (slots: DayTabSlots | null) => {
  override = slots;
};

export const getDayTabSlots = (): DayTabSlots => override ?? DAY_TAB_SLOTS;
