import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { SEED_SCHEDULES } from '@/test/seed';
import { setViewportWidth } from '@/test/viewport';
import AboutPage from '@components/public/AboutPage';
import { fetchCategories } from '@store/slices/categorySlice';
import { setMobileDayTab, setViewMode } from '@store/slices/calendarSlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0));
});
afterEach(() => vi.useRealTimers());

const setup = async (width: number, schedules = SEED_SCHEDULES) => {
  setViewportWidth(width);
  mockApi({
    'GET /schedules': () => json(200, schedules),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, []),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, []),
    'GET /dday-marks': () => json(200, []),
    'GET /diaries': () => json(200, []),
    'GET /diaries/2026-09-25': () => problem(404, 'NOT_FOUND', '일기가 없어요'),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  return renderWithStore(<AppShell />, { store });
};

describe('달력의 역할과 이름 (US-44, #523)', () => {
  it('부모 표가 없는 columnheader 역할을 쓰지 않고, 월간·주간·일간은 이름이 읽히는 묶음', async () => {
    const { store } = await setup(1440);
    expect(screen.getByRole('group', { name: '월간 달력' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader')).not.toBeInTheDocument();
    act(() => void store.dispatch(setViewMode('WEEK')));
    expect(screen.getByRole('group', { name: '주간 시간표' })).toBeInTheDocument();
    act(() => void store.dispatch(setViewMode('DAY')));
    expect(screen.getByRole('group', { name: '일간 시간표' })).toBeInTheDocument();
  });

  it('주차 칸은 보이는 숫자 대신 ‘39주차’라는 글자로 읽힌다', async () => {
    await setup(1440);
    const text = screen.getByText('39주차');
    expect(text).toHaveClass('sr-only');
    expect(text.previousElementSibling).toHaveAttribute('aria-hidden', 'true');
    expect(text.previousElementSibling).toHaveTextContent('39');
  });

  it.each([
    ['목록 보기', 'LIST', 'TIMETABLE'],
    ['일간 Todo 탭', 'DAY', 'TODO'],
    ['일간 일기 탭', 'DAY', 'DIARY'],
  ] as const)('%s: 제목 단계가 h1 다음 h2', async (_name, viewMode, tab) => {
    const { store } = await setup(390);
    act(() => {
      store.dispatch(setViewMode(viewMode));
      store.dispatch(setMobileDayTab(tab));
    });
    const main = within(screen.getByRole('main'));
    expect((await main.findAllByRole('heading', { level: 2 })).length).toBeGreaterThan(0);
    expect(main.queryAllByRole('heading', { level: 3 })).toEqual([]);
  });

  it('소개 화면의 묶음은 모두 제목과 이어져 이름이 있다', () => {
    renderWithStore(<AboutPage />);
    expect(screen.getByRole('region', { name: '시간 배치' })).toBeInTheDocument();
    for (const el of document.querySelectorAll('[aria-labelledby]')) expect(document.getElementById(el.getAttribute('aria-labelledby')!)).not.toBeNull();
  });
});

describe('바뀐 기간을 화면 읽기에 한 번 알린다 (US-44, #523)', () => {
  const regions = () => [...document.querySelectorAll('[aria-live]')].filter((el) => el.textContent);
  const messages = () => regions().map((el) => el.textContent);

  it('PC: 처음에는 말이 없고, 이전·다음·오늘로 바뀐 기간을 한 곳에서만', async () => {
    const { user } = await setup(1440);
    const tools = within(screen.getByRole('banner', { name: '달력 도구' }));
    expect(messages()).toEqual([]);
    await user.click(tools.getByRole('button', { name: '다음' }));
    expect(messages()).toEqual(['2026년 10월']);
    await user.click(tools.getByRole('button', { name: '이전' }));
    expect(messages()).toEqual(['2026년 9월']);
    await user.click(tools.getByRole('button', { name: '다음' }));
    await user.click(tools.getByRole('button', { name: '오늘' }));
    expect(messages()).toEqual(['2026년 9월']);
  });

  it('보기만 바꾸면 말하지 않고, 그 보기에서 옮기면 그 기간을 알린다', async () => {
    const { user } = await setup(1440);
    const tools = within(screen.getByRole('banner', { name: '달력 도구' }));
    await user.click(tools.getByRole('button', { name: '주' }));
    expect(messages()).toEqual([]);
    await user.click(tools.getByRole('button', { name: '다음' }));
    expect(messages()).toEqual(['9월 27일 – 10월 3일']);
  });

  it('모바일: 밀어서 옮겨도 알린다', async () => {
    await setup(390);
    const main = screen.getByRole('main');
    fireEvent.touchStart(main, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(main, { changedTouches: [{ clientX: 80, clientY: 300 }] });
    expect(messages()).toEqual(['2026년 10월']);
  });
});

describe('시간표 스크롤 칸은 키보드로 갈 수 있다 (US-44, #523)', () => {
  const scroller = () => screen.getByRole('group', { name: '시간대별 일정' });

  it.each([
    ['1440px 주간', 1440, 'WEEK'],
    ['1440px 일간', 1440, 'DAY'],
    ['390px 주간', 390, 'WEEK'],
    ['390px 3일', 390, 'THREE_DAY'],
    ['390px 일간', 390, 'DAY'],
  ] as const)('%s: 일정이 없어도 Tab으로 초점을 받고, 이름이 바깥·날짜 칸과 겹치지 않는다', async (_name, width, viewMode) => {
    const { user, store } = await setup(width, []);
    act(() => void store.dispatch(setViewMode(viewMode)));
    const area = scroller();
    expect(area).toBe(screen.getByTestId('timetable-scroll'));
    for (let i = 0; i < 60 && document.activeElement !== area; i += 1) await user.tab();
    expect(area).toHaveFocus();
    const names = screen.getAllByRole('group').map((el) => el.getAttribute('aria-label')).filter(Boolean);
    expect(names.filter((name) => name === '시간대별 일정')).toHaveLength(1);
  });

  it('일정이 있어도 똑같이 초점을 받아서, 일정이 늦게 나와도 초점이 사라지지 않는다', async () => {
    const { store } = await setup(1440);
    act(() => void store.dispatch(setViewMode('WEEK')));
    act(() => scroller().focus());
    expect((await within(scroller()).findAllByRole('button')).length).toBeGreaterThan(0);
    expect(scroller()).toHaveFocus();
  });
});
