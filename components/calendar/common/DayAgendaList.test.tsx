import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { fetchCategories } from '@store/slices/categorySlice';
import { fetchSchedules } from '@store/slices/scheduleSlice';
import { applySettings } from '@store/slices/settingsSlice';
import { fetchScheduledTodos } from '@store/slices/todoSlice';
import { makeStore } from '@store/store';

import { TodoActionsContext } from '@components/todo/TodoActionsContext';
import DayAgendaList from './DayAgendaList';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0));
});
afterEach(() => vi.useRealTimers());

const SCHEDULES = [
  schedule({ id: 1, title: '팀 미팅', start: '2026-09-25T10:00:00', end: '2026-09-25T11:00:00', categoryId: 3, location: { name: '회의실 A' } }),
  schedule({ id: 2, title: '영어 회화', start: '2026-09-25T19:00:00', end: '2026-09-25T20:00:00', url: 'https://meet.example.com/en' }),
];
const TODOS = [
  todo({ id: 11, title: '기획서 초안', time: { start: '11:00', durationMinutes: 90 }, categoryId: 3 }),
  todo({ id: 12, title: '물 마시기', time: { start: '09:00', durationMinutes: 10 }, completed: true }),
];

const setup = async (date = '2026-09-25', schedules = SCHEDULES, todos = TODOS) => {
  mockApi({
    'GET /categories': () => json(200, CATEGORIES),
    'GET /schedules': () => json(200, schedules),
    'GET /todos': () => json(200, todos),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  await store.dispatch(fetchSchedules({ from: date, to: date }));
  await store.dispatch(fetchScheduledTodos({ from: date, to: date }));
  const onOpenSchedule = vi.fn();
  const openTodo = vi.fn();
  const view = renderWithStore(
    <TodoActionsContext.Provider value={{ openTodo, scheduleTodo: vi.fn() }}>
      <DayAgendaList date={date} onOpenSchedule={onOpenSchedule} />
    </TodoActionsContext.Provider>,
    { store }
  );
  return { ...view, onOpenSchedule, openTodo };
};

describe('일간 Todo 탭 아래 그날 일정 목록 (US-17, D-022 · MO-10 ③)', () => {
  it("오늘이면 머리 '오늘 일정', 일정과 시간 지정 Todo를 시간순으로", async () => {
    await setup();
    const list = screen.getByRole('list', { name: '오늘 일정' });
    const rows = within(list).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/09:00.*09:10.*물 마시기.*Todo/),
      expect.stringMatching(/10:00.*11:00.*팀 미팅.*회의실 A/),
      expect.stringMatching(/11:00.*12:30.*기획서 초안.*Todo/),
      expect.stringMatching(/19:00.*20:00.*영어 회화/),
    ]);
  });

  it("다른 날이면 '이날 일정'", async () => {
    await setup('2026-09-26', [], [todo({ id: 21, title: '산책', startDate: '2026-09-26', endDate: '2026-09-26', time: { start: '08:00', durationMinutes: 30 } })]);
    expect(screen.getByRole('list', { name: '이날 일정' })).toHaveTextContent('산책');
  });

  it('일정을 누르면 일정 수정 창, Todo를 누르면 Todo 수정 창', async () => {
    const { user, onOpenSchedule, openTodo } = await setup();
    await user.click(screen.getByRole('button', { name: /팀 미팅/ }));
    expect(onOpenSchedule).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    await user.click(screen.getByRole('button', { name: /기획서 초안/ }));
    expect(openTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 11 }));
  });

  it('URL이 http(s)가 아니면 링크를 그리지 않는다 (#417 safeHttpUrl)', async () => {
    await setup('2026-09-25', [
      schedule({ id: 3, title: '수상한 링크', start: '2026-09-25T15:00:00', end: '2026-09-25T16:00:00', url: 'javascript:alert(1)' }),
      schedule({ id: 4, title: '데이터 링크', start: '2026-09-25T17:00:00', end: '2026-09-25T18:00:00', url: 'data:text/html,hi' }),
    ], []);
    expect(screen.getByText('수상한 링크')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '수상한 링크 링크 열기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '데이터 링크 링크 열기' })).not.toBeInTheDocument();
  });

  it('URL이 있는 일정은 링크 아이콘 (D-021)', async () => {
    await setup();
    expect(screen.getByRole('link', { name: '영어 회화 링크 열기' })).toHaveAttribute('href', 'https://meet.example.com/en');
  });

  it('완료한 Todo도 남고 줄 긋기 (US-15 Q1과 같게)', async () => {
    await setup();
    expect(screen.getByText('물 마시기')).toHaveClass('line-through');
  });

  it('없으면 안내', async () => {
    await setup('2026-09-25', [], []);
    expect(screen.getByText('이날 일정이 없어요')).toBeInTheDocument();
  });
});

describe('12시간 시각은 모바일·폴드(768px 미만)에서 한 줄 (#443 후속)', () => {
  it("12시간: '오후 12:30'처럼 긴 시각도 줄바꿈 없는 칸, 24시간: 원래 폭 그대로", async () => {
    const { store } = await setup();
    expect(screen.getByText('12:30').parentElement).toHaveClass('w-10');
    expect(screen.getByText('12:30').parentElement).not.toHaveClass('max-tablet:whitespace-nowrap');
    act(() => void store.dispatch(applySettings({ timeFormat: '12H' })));
    expect(screen.getByText('오후 12:30').parentElement).toHaveClass('max-tablet:whitespace-nowrap', 'max-tablet:w-auto');
  });
});

describe('확대해도 줄의 제목을 알아볼 수 있음 (#443 PO 8091103397)', () => {
  it("제목은 5글자 자리를 지키고, 모자라면 장소·'Todo'가 아랫줄로", async () => {
    await setup();
    for (const [title, side] of [['팀 미팅', '회의실 A'], ['기획서 초안', 'Todo']]) {
      const block = screen.getByRole('button', { name: new RegExp(title) });
      expect(block).toHaveClass('flex-wrap');
      expect(within(block).getByText(title)).toHaveClass('flex-1', 'basis-[5em]');
      expect(within(block).getByText(side)).toHaveClass('ml-auto', 'max-w-full');
    }
  });
});

describe('좁은 목록에서 링크가 있는 일정도 제목이 다섯 글자 자리를 지킨다 (#443 PO 8222626401)', () => {
  it('24시간·12시간 모두 블록 자리가 모자라면 시각 아랫줄로 내려가고, 링크가 있으면 링크 폭만큼 더 일찍 내려간다', async () => {
    const { store } = await setup();
    const block = (name: RegExp) => screen.getByRole('button', { name }).parentElement;
    expect(block(/영어 회화/)?.parentElement).toHaveClass('max-tablet:flex-wrap');
    expect(block(/영어 회화/)).toHaveClass('max-tablet:basis-[9.5em]');
    expect(block(/팀 미팅/)).toHaveClass('max-tablet:basis-[6em]');
    act(() => void store.dispatch(applySettings({ timeFormat: '12H' })));
    expect(block(/영어 회화/)).toHaveClass('max-tablet:basis-[9.5em]');
    expect(block(/팀 미팅/)).toHaveClass('max-tablet:basis-[9em]');
  });
});
