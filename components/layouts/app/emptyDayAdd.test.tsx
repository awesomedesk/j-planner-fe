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

/** 빈 날의 안내: PC 일간 목록·모바일 목록(#543 · #531 1안), 모바일 날짜 시트·폴드 날짜 패널·모바일 일간 Todo 탭(D-168, #545) */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0)); // 2026-09-25(금)
});
afterEach(() => vi.useRealTimers());

const WORK = schedule({ id: 1, title: '회의', start: '2026-09-22T10:00:00', end: '2026-09-22T11:00:00', categoryId: 3 });
type Answer = MockResponse | Promise<MockResponse>;

type Place = 'DAY' | 'LIST' | 'SHEET' | 'FOLD' | 'TODO_TAB';
const WIDTH: Record<Place, number> = { DAY: 1440, LIST: 390, SHEET: 390, FOLD: 700, TODO_TAB: 390 };

const setup = async (mode: Place, over: { schedules?: () => Answer; todos?: () => Answer; filter?: number[] } = {}) => {
  setViewportWidth(WIDTH[mode]);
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
  store.dispatch(setViewMode(mode === 'LIST' ? 'LIST' : mode === 'SHEET' || mode === 'FOLD' ? 'MONTH' : 'DAY'));
  if (over.filter) store.dispatch(setCategoryFilter(over.filter));
  const result = renderWithStore(<AppShell />, { store });
  if (mode === 'SHEET') await result.user.click(within(await screen.findByRole('group', { name: '월간 달력' })).getByRole('button', { name: /^9월 25일 \(금\)/ }));
  if (mode === 'TODO_TAB') await result.user.click(await screen.findByRole('tab', { name: 'Todo' }));
  return { api, ...result };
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
  { name: '모바일 날짜 시트', mode: 'SHEET' as const, day: () => screen.getByRole('region', { name: '9월 25일 (금) 날짜 시트' }), empty: '이날 일정이 없어요' },
  { name: '폴드 날짜 패널', mode: 'FOLD' as const, day: () => screen.getByRole('complementary', { name: '날짜 패널' }), empty: '이날 일정이 없어요' },
  { name: '모바일 일간 Todo 탭의 그날 일정', mode: 'TODO_TAB' as const, day: () => screen.getByRole('region', { name: '오늘 일정' }), empty: '이날 일정이 없어요' },
];
/** 월간의 날짜 시트·패널은 일정만 보인다 */
const KINDS = (mode: Place) => (mode === 'SHEET' || mode === 'FOLD' ? ['일정'] : ['일정', 'Todo']);
const ADD = '9월 25일 (금) 일정 추가';
const FILTERED = '고른 카테고리에는 일정이 없어요';
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

describe.each(VIEWS)('$name (#543·545)', ({ mode, day, empty }) => {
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
    // 그날 머리에 버튼이 없는 Todo 탭은 본문으로
    expect(mode === 'TODO_TAB' ? screen.getByRole('main') : day()).toContainElement(document.activeElement as HTMLElement);
    expect(await within(day()).findByRole('button', { name: ADD })).toBeInTheDocument();
  });

  it.each(KINDS(mode))('%s을(를) 아직 받는 중이면 비어 있다고 하지 않는다', async (kind) => {
    let answer: (value: MockResponse) => void = () => undefined;
    const slow = () => new Promise<MockResponse>((resolve) => (answer = resolve));
    await setup(mode, kind === '일정' ? { schedules: slow } : { todos: slow });
    await settle();
    expect(within(day()).queryByText(empty)).not.toBeInTheDocument();
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    answer(json(200, []));
    expect(await within(day()).findByRole('button', { name: ADD })).toBeInTheDocument();
  });

  it.each(KINDS(mode))('%s 조회에 실패하면 비어 있다고 하지 않고 [다시 시도]', async (kind) => {
    let fail = true;
    const answer = (items: (Schedule | Todo)[]) => () => (fail ? problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') : json(200, items));
    const done = { id: 9, startDate: '2026-09-25', endDate: '2026-09-25', time: { start: '12:00', durationMinutes: 60 } };
    const { user } = await setup(mode, kind === '일정' ? { schedules: answer([]) } : { todos: answer([todo({ title: '자료 정리', ...done })]) });
    await settle();
    const around = mode === 'LIST' ? screen.getByRole('region', { name: '목록 보기' }) : day();
    expect(await within(around).findByText('일정을 불러오지 못했어요. 다시 시도해 주세요.')).toBeInTheDocument();
    expect(within(day()).queryByText(empty)).not.toBeInTheDocument();
    expect(within(day()).queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    fail = false;
    await user.click(within(around).getByRole('button', { name: '다시 시도' }));
    expect(document.body).not.toHaveFocus();
    expect(await within(day()).findByRole('button', { name: kind === '일정' ? ADD : /자료 정리/ })).toBeInTheDocument();
    expect(within(around).queryByText('일정을 불러오지 못했어요. 다시 시도해 주세요.')).not.toBeInTheDocument();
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

describe('폴드 날짜 패널: 달력에 보이지 않는 날 (D-168, #545)', () => {
  it('미니 달력으로 이번 주 밖의 날을 고르면 그날을 따로 받고, 받기 전에는 비었다고 하지 않는다', async () => {
    const far = schedule({ id: 5, title: '치과', start: '2026-09-10T10:00:00', end: '2026-09-10T11:00:00', categoryId: 3 });
    let answer: (value: MockResponse) => void = () => undefined;
    let isWeekLoaded = false;
    const { user, api, store } = await setup('FOLD', {
      schedules: () => {
        if (!isWeekLoaded) return json(200, [WORK]);
        return new Promise<MockResponse>((resolve) => (answer = resolve));
      },
    });
    store.dispatch(setViewMode('WEEK'));
    const panel = screen.getByRole('complementary', { name: '날짜 패널' });
    expect(await within(panel).findByRole('button', { name: ADD })).toBeInTheDocument();
    await settle();
    isWeekLoaded = true;
    await user.click(within(panel).getByRole('button', { name: '10일 (목)' }));
    await settle();
    expect(within(panel).queryByText('이날 일정이 없어요')).not.toBeInTheDocument();
    const query = api.calls('GET /schedules').at(-1)!.query;
    expect([query.get('from'), query.get('to')]).toEqual(['2026-09-10', '2026-09-10']);
    answer(json(200, [far]));
    expect(await within(panel).findByRole('button', { name: /치과/ })).toBeInTheDocument();
  });

  it('달을 넘길 때는 달력이 받은 것을 쓰고 따로 받지 않는다', async () => {
    const { user, api } = await setup('FOLD');
    await settle();
    const before = api.calls('GET /schedules').length;
    await user.click(screen.getByRole('button', { name: '다음' }));
    await settle();
    expect(api.calls('GET /schedules')).toHaveLength(before + 1);
  });
});
