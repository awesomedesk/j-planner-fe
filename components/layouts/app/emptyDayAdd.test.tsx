import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Schedule, Todo } from '@/types/api';
import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import { setCategoryFilter, setViewMode } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { refreshSchedules } from '@store/slices/scheduleSlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

/** 빈 PC 일간 목록·모바일 목록의 [일정 추가] (US-28, #543 · #531 1안) */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0)); // 2026-09-25(금)
});
afterEach(() => vi.useRealTimers());

const WORK = schedule({ id: 1, title: '회의', start: '2026-09-22T10:00:00', end: '2026-09-22T11:00:00', categoryId: 3 });
type Answer = MockResponse | Promise<MockResponse>;

const setup = async (mode: 'DAY' | 'LIST', over: { schedules?: () => Answer; todos?: () => Answer; filter?: number[] } = {}) => {
  setViewportWidth(mode === 'DAY' ? 1440 : 390);
  const saved: Schedule[] = [];
  const api = mockApi({
    'GET /schedules': (req) => {
      if (over.schedules) return over.schedules();
      const ids = req.query.getAll('categoryId').map(Number);
      return json(200, [WORK, ...saved].filter((item) => ids.length === 0 || ids.includes(item.categoryId)));
    },
    'POST /schedules': (req) => {
      const created = { ...WORK, ...(req.body as object), id: 50 };
      saved.push(created);
      return json(201, created);
    },
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': (req) => (req.query.get('scheduled') === 'true' ? (over.todos?.() ?? json(200, [])) : json(200, [])),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, []),
    'GET /dday-marks': () => json(200, []),
    'GET /diaries': () => json(200, []),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  store.dispatch(setViewMode(mode));
  if (over.filter) store.dispatch(setCategoryFilter(over.filter));
  return { api, ...renderWithStore(<AppShell />, { store }) };
};

const VIEWS = [
  {
    name: 'PC 일간 목록',
    mode: 'DAY' as const,
    day: () => screen.getByRole('complementary', { name: '9월 25일 (금) 일정' }),
    empty: '이날 일정이 없어요.',
  },
  {
    name: '모바일 목록',
    mode: 'LIST' as const,
    day: () => within(screen.getByRole('region', { name: '목록 보기' })).getByRole('region', { name: '9월 25일 (금)' }),
    empty: '일정이 없어요',
  },
];
const ADD = '9월 25일 (금) 일정 추가';
const FILTERED = '고른 카테고리에는 일정이 없어요';
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

describe.each(VIEWS)('$name (#543)', ({ mode, day, empty }) => {
  it('비면 [일정 추가] → 그 날짜의 일정 창. 저장하면 새 일정에 초점', async () => {
    const { user } = await setup(mode);
    const add = await within(day()).findByRole('button', { name: ADD });
    expect(within(day()).getByText(empty)).toBeInTheDocument();
    expect(add).toHaveClass('min-h-9');
    await user.click(add);
    expect(screen.getByLabelText('시작 날짜')).toHaveValue('2026-09-25');
    await user.type(screen.getByRole('textbox', { name: '제목' }), '첫 일정');
    await user.click(screen.getAllByRole('button', { name: '저장' })[0]);
    const item = await within(day()).findByRole('button', { name: /첫 일정/ });
    await waitFor(() => expect(item).toHaveFocus());
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
  });

  it('저장하지 않고 닫으면 [일정 추가]로 초점이 돌아온다', async () => {
    const { user } = await setup(mode);
    await user.click(await within(day()).findByRole('button', { name: ADD }));
    await user.keyboard('{Escape}');
    expect(within(day()).getByRole('button', { name: ADD })).toHaveFocus();
  });

  it('카테고리 필터를 고른 채 비면 추가 대신 [필터 해제]부터. 해제하면 같은 자리에서 추가할 수 있다', async () => {
    const { user, store } = await setup(mode, { filter: [2] });
    const clear = await within(day()).findByRole('button', { name: '필터 해제' });
    expect(within(day()).getByText(FILTERED)).toBeInTheDocument();
    expect(within(day()).queryByText(empty)).not.toBeInTheDocument();
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    await user.click(clear);
    expect(store.getState().calendar.categoryFilter).toBeNull();
    expect(day()).toContainElement(document.activeElement as HTMLElement);
    expect(await within(day()).findByRole('button', { name: ADD })).toBeInTheDocument();
  });

  it.each(['일정', 'Todo'])('%s을(를) 아직 받는 중이면 비어 있다고 하지 않는다', async (kind) => {
    let answer: (value: MockResponse) => void = () => undefined;
    const slow = () => new Promise<MockResponse>((resolve) => (answer = resolve));
    await setup(mode, kind === '일정' ? { schedules: slow } : { todos: slow });
    await settle();
    expect(within(day()).queryByText(empty)).not.toBeInTheDocument();
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    answer(json(200, []));
    expect(await within(day()).findByRole('button', { name: ADD })).toBeInTheDocument();
  });

  it.each(['일정', 'Todo'])('%s 조회에 실패하면 비어 있다고 하지 않고 [다시 시도]', async (kind) => {
    let fail = true;
    const answer = (items: (Schedule | Todo)[]) => () => (fail ? problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') : json(200, items));
    const done = { id: 9, startDate: '2026-09-25', endDate: '2026-09-25', time: { start: '12:00', durationMinutes: 60 } };
    const { user } = await setup(mode, kind === '일정' ? { schedules: answer([]) } : { todos: answer([todo({ title: '자료 정리', ...done })]) });
    expect(await screen.findByText('일정을 불러오지 못했어요. 다시 시도해 주세요.')).toBeInTheDocument();
    expect(within(day()).queryByText(empty)).not.toBeInTheDocument();
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await within(day()).findByRole('button', { name: kind === '일정' ? ADD : /자료 정리/ })).toBeInTheDocument();
    expect(screen.queryByText('일정을 불러오지 못했어요. 다시 시도해 주세요.')).not.toBeInTheDocument();
  });
});

describe('모바일 목록의 다른 날 (#543)', () => {
  it('일정이 있는 날에는 [일정 추가]가 없고, 저장 뒤 같은 주를 다시 받는 동안 빈 날 안내가 깜빡이지 않는다', async () => {
    let slow = false;
    const { store } = await setup('LIST', { schedules: () => (slow ? new Promise(() => undefined) : json(200, [WORK])) });
    const list = screen.getByRole('region', { name: '목록 보기' });
    await waitFor(() => expect(within(list).getAllByRole('button', { name: /일정 추가$/ })).toHaveLength(6));
    expect(within(list).queryByRole('button', { name: '9월 22일 (화) 일정 추가' })).not.toBeInTheDocument();
    slow = true;
    void store.dispatch(refreshSchedules());
    await settle();
    expect(within(list).getAllByRole('button', { name: /일정 추가$/ })).toHaveLength(6);
  });
});
