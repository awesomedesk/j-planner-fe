import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DdayMark } from '@/types/api';
import { ddayFixture } from '@/test/ddayFixtures';
import { CATEGORIES, todo } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { SEED_SCHEDULES } from '@/test/seed';
import { setViewportWidth } from '@/test/viewport';
import { setViewMode } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0)); // 2026-09-25(금)
});
afterEach(() => vi.useRealTimers());

const TIMED_TODO = todo({ id: 31, title: '보고서 마감', startDate: '2026-09-24', endDate: '2026-09-24', time: { start: '16:00', durationMinutes: 30 } });
const MARKS: DdayMark[] = [{ ddayId: 1, date: '2026-09-22', label: 'D-3', kind: 'LAST_DAYS' }];

const setup = async (width = 390) => {
  setViewportWidth(width);
  const api = mockApi({
    'GET /schedules': () => json(200, SEED_SCHEDULES),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': (req) => json(200, req.query.get('scheduled') === 'true' ? [TIMED_TODO] : []),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, [ddayFixture({ id: 1, title: '기말 시험' })]),
    'GET /dday-marks': () => json(200, MARKS),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  return { api, ...renderWithStore(<AppShell />, { store }) };
};

const mobileHeader = () => screen.getByRole('banner', { name: '모바일 머리' });
const mobileTitle = () => within(mobileHeader()).getByRole('heading').textContent;
const pickView = async (user: Awaited<ReturnType<typeof setup>>['user'], label: string) => {
  await user.click(within(mobileHeader()).getByRole('button', { name: /^화면 선택: / }));
  await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name: label }));
};
const swipe = (dx: number) => {
  const main = screen.getByRole('main');
  fireEvent.touchStart(main, { touches: [{ clientX: 200, clientY: 300 }] });
  fireEvent.touchEnd(main, { changedTouches: [{ clientX: 200 + dx, clientY: 300 }] });
};

describe('모바일 3일 보기 (US-29, D-025 · MO-20)', () => {
  it("드롭다운 '3일' → 오늘이 맨 왼쪽인 3칸 시간표, 제목 '9월 25일 – 27일'", async () => {
    const { user, store } = await setup();
    await pickView(user, '3일');
    expect(store.getState().calendar.viewMode).toBe('THREE_DAY');
    expect(mobileTitle()).toBe('9월 25일 – 27일');
    expect(within(mobileHeader()).getByRole('button', { name: /^화면 선택: / })).toHaveTextContent('3일');

    const timetable = screen.getByLabelText('3일 시간표');
    const columns = within(timetable)
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'))
      .filter((name) => name?.endsWith('시간표'));
    expect(columns).toEqual(['9월 25일 (금) 시간표', '9월 26일 (토) 시간표', '9월 27일 (일) 시간표']);
    expect(within(timetable).getByRole('button', { name: '9월 25일 (금)' })).toHaveAttribute('aria-current', 'date');
  });

  it('그 사흘의 일정만 받아 와 시간표·종일 줄에 그린다 (블록 규칙은 주간과 같음, D-025)', async () => {
    const { api, user } = await setup();
    await pickView(user, '3일');
    const timetable = screen.getByLabelText('3일 시간표');
    expect(await within(timetable).findByRole('button', { name: /치과/ })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '종일' })).getByRole('button', { name: /가족 여행/ })).toBeInTheDocument();
    expect(within(timetable).queryByRole('button', { name: /팀 주간 회의/ })).not.toBeInTheDocument(); // 21일
    await waitFor(() => expect(api.calls('GET /schedules').at(-1)?.query.toString()).toBe('from=2026-09-25&to=2026-09-27'));
  });

  it('왼쪽으로 밀면 3일 뒤, 오른쪽으로 밀면 3일 앞 (D-128: 25~27 → 28~30 / 22~24), 오늘로 돌아오기', async () => {
    const { user } = await setup();
    await pickView(user, '3일');
    swipe(-120);
    expect(mobileTitle()).toBe('9월 28일 – 30일');
    swipe(120);
    swipe(120);
    expect(mobileTitle()).toBe('9월 22일 – 24일');
    const today = within(mobileHeader()).getByRole('button', { name: '오늘' });
    await user.click(today);
    expect(mobileTitle()).toBe('9월 25일 – 27일');
  });

  it('달이 바뀌는 넘김: 28~30 → 10월 1일 – 3일', async () => {
    const { user } = await setup();
    await pickView(user, '3일');
    swipe(-120);
    swipe(-120);
    expect(mobileTitle()).toBe('10월 1일 – 3일');
    const columns = within(screen.getByLabelText('3일 시간표'))
      .getAllByRole('group')
      .map((g) => g.getAttribute('aria-label'))
      .filter((name) => name?.endsWith('시간표'));
    expect(columns).toEqual(['10월 1일 (목) 시간표', '10월 2일 (금) 시간표', '10월 3일 (토) 시간표']);
  });

  it('날짜 머리글을 두 번 누르면 그날 일간 (주간과 같게, D-015)', async () => {
    const { user, store } = await setup();
    await pickView(user, '3일');
    await user.dblClick(within(screen.getByLabelText('3일 시간표')).getByRole('button', { name: '9월 26일 (토)' }));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: '2026-09-26' });
  });
});

/** 날짜 · 제목 · 칸 이름. 오늘 = 2월 28일 */
const FEBRUARY = [
  {
    label: '2028년 윤년: 2월 28일 – 3월 1일',
    year: 2028,
    previous: { range: 'from=2028-02-25&to=2028-02-27', title: '2월 25일 – 27일', days: ['2월 25일 (금)', '2월 26일 (토)', '2월 27일 (일)'] },
    current: { range: 'from=2028-02-28&to=2028-03-01', title: '2월 28일 – 3월 1일', days: ['2월 28일 (월)', '2월 29일 (화)', '3월 1일 (수)'] },
    next: { range: 'from=2028-03-02&to=2028-03-04', title: '3월 2일 – 4일', days: ['3월 2일 (목)', '3월 3일 (금)', '3월 4일 (토)'] },
    dates: ['2028-02-28', '2028-02-29', '2028-03-01'],
  },
  {
    label: '2027년 평년: 2월 28일 – 3월 2일',
    year: 2027,
    previous: { range: 'from=2027-02-25&to=2027-02-27', title: '2월 25일 – 27일', days: ['2월 25일 (목)', '2월 26일 (금)', '2월 27일 (토)'] },
    current: { range: 'from=2027-02-28&to=2027-03-02', title: '2월 28일 – 3월 2일', days: ['2월 28일 (일)', '3월 1일 (월)', '3월 2일 (화)'] },
    next: { range: 'from=2027-03-03&to=2027-03-05', title: '3월 3일 – 5일', days: ['3월 3일 (수)', '3월 4일 (목)', '3월 5일 (금)'] },
    dates: ['2027-02-28', '2027-03-01', '2027-03-02'],
  },
];

describe.each(FEBRUARY)('모바일 3일 보기의 2월 끝 — $label (US-29, D-128, #529)', ({ year, previous, current, next, dates }) => {
  beforeEach(() => vi.setSystemTime(new Date(year, 1, 28, 10, 0)));

  const timetable = () => screen.getByLabelText('3일 시간표');
  const head = (name: string) => within(timetable()).getByRole('button', { name });
  const expectDays = async (api: Awaited<ReturnType<typeof setup>>['api'], expected: typeof current) => {
    expect(mobileTitle()).toBe(expected.title);
    const columns = within(timetable())
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'))
      .filter((name) => name?.endsWith('시간표'));
    expect(columns).toEqual(expected.days.map((day) => `${day} 시간표`));
    await waitFor(() => expect(api.calls('GET /schedules').at(-1)?.query.toString()).toBe(expected.range));
  };

  it('양방향으로 세 날짜씩: 빠지거나 겹치는 날 없이 넘기고 되돌아온다', async () => {
    const { api, user } = await setup();
    await pickView(user, '3일');
    await expectDays(api, current);
    swipe(-120);
    await expectDays(api, next);
    swipe(120);
    await expectDays(api, current);
    swipe(120);
    await expectDays(api, previous);
    swipe(-120);
    await expectDays(api, current);
  });

  it.each([
    ['다음', -120],
    ['이전', 120],
  ])('%s 묶음에서 [오늘] → 2월 28일이 맨 왼쪽, 일간도 2월 28일', async (_, dx) => {
    const { api, user, store } = await setup();
    await pickView(user, '3일');
    await user.click(head(current.days[2]));
    swipe(dx);
    await user.click(within(mobileHeader()).getByRole('button', { name: '오늘' }));
    await expectDays(api, current);
    expect(head(current.days[0])).toHaveAttribute('aria-current', 'date');
    await pickView(user, '일간');
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: dates[0], selectedDate: dates[0] });
    expect(mobileTitle()).toBe(current.days[0]);
  });

  it.each([1, 2, 3])('%i번째 칸을 고르고 양쪽으로 넘겼다 돌아와 일간으로 바꾸면 고른 그날', async (nth) => {
    const index = nth - 1;
    const { user, store } = await setup();
    await pickView(user, '3일');
    await user.click(head(current.days[index]));
    for (const dx of [-120, 120, 120, -120]) swipe(dx);
    expect(store.getState().calendar.selectedDate).toBe(dates[index]);
    await pickView(user, '일간');
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: dates[index], selectedDate: dates[index] });
    expect(mobileTitle()).toBe(current.days[index]);
    expect(screen.getByRole('group', { name: `${current.days[index]} 시간표` })).toBeInTheDocument();
  });

  it('고른 칸은 넘기면 같은 자리의 날짜로 옮겨 가고 일간도 그날', async () => {
    const { user, store } = await setup();
    await pickView(user, '3일');
    await user.click(head(current.days[1]));
    swipe(-120);
    await pickView(user, '일간');
    expect(mobileTitle()).toBe(next.days[1]);
    expect(store.getState().calendar.selectedDate).toBe(store.getState().calendar.viewDate);
  });

  it.each([2, 3])('%i번째 칸의 날짜를 두 번 누르면 그날 일간', async (nth) => {
    const index = nth - 1;
    const { user, store } = await setup();
    await pickView(user, '3일');
    await user.dblClick(head(current.days[index]));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: dates[index], selectedDate: dates[index] });
    expect(mobileTitle()).toBe(current.days[index]);
  });
});

describe('모바일 목록 보기 (US-29, D-022 · MO-19)', () => {
  const listView = () => screen.getByRole('region', { name: '목록 보기' });
  const daySection = (name: string) => within(listView()).getByRole('region', { name });

  it("드롭다운 '목록' → 그 주 7일을 요일별로, 제목은 주 기간", async () => {
    const { user, store } = await setup();
    await pickView(user, '목록');
    expect(store.getState().calendar.viewMode).toBe('LIST');
    expect(mobileTitle()).toBe('9월 20일 – 26일');
    const days = within(listView()).getAllByRole('region').map((section) => section.getAttribute('aria-label'));
    expect(days).toEqual([
      '9월 20일 (일)',
      '9월 21일 (월)',
      '9월 22일 (화)',
      '9월 23일 (수)',
      '9월 24일 (목)',
      '9월 25일 (금)',
      '9월 26일 (토)',
    ]);
    expect(within(daySection('9월 25일 (금)')).getByRole('heading')).toHaveTextContent('오늘');
  });

  it('날마다 일정과 시간 지정 Todo를 시간순으로 (일간 Todo 탭의 그날 일정과 같은 모양, D-022), 없는 날은 안내', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    const friday = daySection('9월 25일 (금)');
    await waitFor(() => expect(within(friday).getAllByRole('listitem')).toHaveLength(4));
    expect(within(friday).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/07:00.*08:00.*헬스장/),
      expect.stringMatching(/14:30.*15:00.*치과/),
      expect.stringMatching(/19:00.*20:00.*영어 회화/),
      expect.stringMatching(/20:30.*22:00.*저녁 약속/),
    ]);
    expect(within(daySection('9월 24일 (목)')).getByRole('listitem')).toHaveTextContent(/16:00.*16:30.*보고서 마감.*Todo/);
    expect(within(daySection('9월 26일 (토)')).getByRole('listitem')).toHaveTextContent(/종일.*가족 여행/);
    expect(within(daySection('9월 23일 (수)')).getByText('일정이 없어요')).toBeInTheDocument();
  });

  it('D-Day 칩도 그날에 보인다 (06 달력 표시: 모바일 목록도 같은 칩)', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    expect(await within(daySection('9월 22일 (화)')).findByRole('button', { name: 'D-3 기말 시험' })).toBeInTheDocument();
  });

  it('일정을 누르면 일정 수정 창', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    await user.click(await within(daySection('9월 25일 (금)')).findByRole('button', { name: /치과/ }));
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toBeInTheDocument();
  });

  it('날짜 머리를 누르면 그날 일간 (하루 계획)', async () => {
    const { user, store } = await setup();
    await pickView(user, '목록');
    await user.click(within(daySection('9월 23일 (수)')).getByRole('button', { name: '9월 23일 (수) 하루 계획 보기' }));
    expect(store.getState().calendar).toMatchObject({ viewMode: 'DAY', viewDate: '2026-09-23', selectedDate: '2026-09-23' });
  });

  it('왼쪽으로 밀면 다음 주, 오른쪽으로 밀면 지난주', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    swipe(-120);
    expect(mobileTitle()).toBe('9월 27일 – 10월 3일');
    swipe(120);
    swipe(120);
    expect(mobileTitle()).toBe('9월 13일 – 19일');
  });
});

describe('목록 보기의 초점과 누르는 자리 (#443 PO 8091103397)', () => {
  it('초점이 옮겨 갈 때 + 버튼 자리를 비우고 스크롤한다', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    expect(screen.getByRole('region', { name: '목록 보기' })).toHaveClass('pb-24', 'scroll-pb-24');
  });

  it('날짜 머리는 높이 24px 이상으로 누를 수 있다 (글자 자리는 그대로)', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    expect(screen.getByRole('button', { name: '9월 25일 (금) 하루 계획 보기' })).toHaveClass('-my-1', 'py-1');
  });

  it('좁아지면 화면 선택 줄의 필터가 아랫줄로 — 오늘과 겹치지 않는다', async () => {
    const { user } = await setup();
    await pickView(user, '목록');
    const filter = within(mobileHeader()).getByRole('button', { name: /카테고리 필터/ });
    expect(filter.parentElement).toHaveClass('flex-wrap');
    expect(within(mobileHeader()).getByRole('button', { name: '오늘' }).parentElement).toHaveClass('shrink-0');
  });
});

describe('넓은 폭에서 3일·목록 (US-29 모바일 전용)', () => {
  it('3일·목록을 고른 채 태블릿·PC 폭이면 주간 시간표로 보이고 PC 버튼은 주가 눌린 상태', async () => {
    const store = makeStore();
    setViewportWidth(1440);
    mockApi({
      'GET /schedules': () => json(200, SEED_SCHEDULES),
      'GET /categories': () => json(200, CATEGORIES),
      'GET /todos': () => json(200, []),
      'GET /memos': () => json(200, []),
      'GET /ddays': () => json(200, []),
      'GET /dday-marks': () => json(200, []),
    });
    await store.dispatch(fetchCategories());
    store.dispatch(setViewMode('LIST'));
    renderWithStore(<AppShell />, { store });
    expect(screen.getByLabelText('주간 시간표')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '목록 보기' })).not.toBeInTheDocument();
    const pcHeader = screen.getByRole('banner', { name: '달력 도구' });
    expect(within(pcHeader).getByRole('button', { name: '주' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(pcHeader).getByRole('heading')).toHaveTextContent('9월 20일 – 26일');
  });
});
