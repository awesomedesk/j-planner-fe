import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CalendarViewMode } from '@/types/calendar';
import { ddayFixture } from '@/test/ddayFixtures';
import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import { selectDate, setTimetableTopMinutes, setViewMode } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { hideNotices } from '@store/slices/noticeSlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

/** 켜 둔 화면에서 날이 바뀔 때 (D-165, #545) */
const at = (iso: string) => vi.setSystemTime(new Date(`${iso}+09:00`));
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
/** 창으로 돌아온 것 */
const comeBack = async () => {
  fireEvent.focus(window);
  await settle();
};

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  at('2026-09-30T23:59:00'); // 수요일, 달의 마지막 날
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const KINDS = ['GET /schedules', 'GET /todos', 'GET /ddays', 'GET /dday-marks', 'GET /diaries'] as const;

const setup = async (mode: CalendarViewMode = 'MONTH', width = 1440) => {
  setViewportWidth(width);
  let fail = false;
  const answer = (body: () => unknown) => () => (fail ? problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') : json(200, body()));
  /** 서버의 오늘(한국) */
  const serverToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const api = mockApi({
    'GET /schedules': answer(() => [schedule({ id: 1, title: '회의', start: '2026-09-30T10:00:00', end: '2026-09-30T11:00:00' })]),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': (req) =>
      answer(() =>
        req.query.get('scheduled') === 'true' || req.query.get('completedOn')
          ? []
          : req.query.get('date') === serverToday() || req.query.get('date') === '2026-09-30'
            ? [todo({ id: 7, title: '남은 일', startDate: '2026-09-30', endDate: '2026-09-30', overdue: serverToday() > '2026-09-30' })]
            : []
      )(),
    'GET /memos': () => json(200, []),
    'GET /ddays': answer(() => [ddayFixture({ id: 3, title: '시험', today: { value: 0, label: serverToday() > '2026-09-30' ? 'D-2' : 'D-3' } })]),
    'GET /dday-marks': answer(() => []),
    'GET /diaries': answer(() => []),
    'GET /diaries/2026-09-30': () => problem(404, 'NOT_FOUND', '없어요'),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  store.dispatch(setViewMode(mode));
  const result = renderWithStore(<AppShell />, { store });
  await settle();
  const counts = () => KINDS.map((key) => api.calls(key).filter((call) => !call.query.get('completedOn')).length);
  return { api, counts, setFail: (value: boolean) => (fail = value), ...result };
};
const dates = (store: ReturnType<typeof makeStore>) => {
  const { viewDate, selectedDate } = store.getState().calendar;
  return [viewDate, selectedDate];
};
const sidebar = () => screen.getByRole('complementary', { name: '사이드바' });

describe('오늘을 따라가는 상태 (D-165)', () => {
  it('자정이 지나면 달력·사이드바가 새 오늘로 옮겨지고 지난 Todo와 D-Day도 새 날짜다. 종류마다 한 번만 받는다', async () => {
    const { store, counts } = await setup();
    expect(within(sidebar()).getByText('D-3')).toBeInTheDocument();
    const before = counts();
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    expect(screen.getAllByText('2026년 10월').length).toBeGreaterThan(0);
    expect(within(sidebar()).getByText('D-2')).toBeInTheDocument();
    expect(within(sidebar()).getByText(/지남/)).toBeInTheDocument();
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it('이틀 뒤에 돌아와도 한 번만 받고, 날짜가 같으면 돌아와도 받지 않는다', async () => {
    const { store, counts } = await setup();
    const before = counts();
    await comeBack();
    expect(counts()).toEqual(before);
    at('2026-10-02T09:00:00');
    fireEvent(document, new Event('visibilitychange'));
    fireEvent.focus(window);
    fireEvent(window, new Event('pageshow'));
    fireEvent(window, new Event('online'));
    await settle();
    expect(dates(store)).toEqual(['2026-10-02', '2026-10-02']);
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it.each(['WEEK', 'DAY'] as const)('%s 시간표는 보던 시간 그대로, 초점도 그대로 옮겨진다', async (mode) => {
    const { store, counts } = await setup(mode);
    act(() => void store.dispatch(setTimetableTopMinutes(300)));
    const today = screen.getAllByRole('button', { name: '오늘' })[0];
    today.focus();
    const reset = store.getState().calendar.timetableScrollReset;
    const before = counts();
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    expect(store.getState().calendar.timetableTopMinutes).toBe(300);
    expect(store.getState().calendar.timetableScrollReset).toBe(reset);
    expect(today).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // 일정 · Todo 박스와 시간표 Todo · D-Day 목록 · D-Day 표시 (일기 표시는 월간에만)
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 2, 1, 1, 0]);
  });

  it('초점이 있던 날짜 버튼이 새 달에 없으면 본문으로 (초점을 잃지 않게)', async () => {
    await setup();
    const day30 = within(screen.getAllByRole('region', { name: '미니 달력' })[0]).getByRole('button', { name: '30일 (수)' });
    day30.focus();
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(day30).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('[오늘]을 누르면 다시 따라가고, ≡ 메뉴로 연 오늘도 따라간다', async () => {
    const { user, store } = await setup('MONTH', 390);
    act(() => void store.dispatch(selectDate('2026-09-10')));
    await user.click(screen.getAllByRole('button', { name: '오늘' }).at(-1)!);
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    act(() => void store.dispatch(selectDate('2026-10-10')));
    await user.click(screen.getByRole('button', { name: '메뉴' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Todo' }));
    at('2026-10-02T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-02', '2026-10-02']);
    expect(store.getState().calendar.mobileDayTab).toBe('TODO');
  });
});

describe('옮기지 않는 상태 (D-165)', () => {
  it('직접 고른 날짜는 그대로 두고 오늘 표시와 자료만 바뀐다', async () => {
    const { user, store, counts } = await setup();
    const mini = screen.getAllByRole('region', { name: '미니 달력' }).at(-1)!;
    await user.click(within(mini).getByRole('button', { name: '30일 (수)' }));
    const before = counts();
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    expect(within(mini).getByRole('button', { name: '30일 (수)' })).not.toHaveAttribute('aria-current');
    expect(within(sidebar()).getByText('D-2')).toBeInTheDocument();
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it('기간을 넘긴 뒤에도 보던 날짜 그대로', async () => {
    const { user, store } = await setup('DAY');
    await user.click(screen.getByRole('button', { name: '다음' }));
    at('2026-10-02T09:00:00');
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
  });

  it('입력 창이 열려 있으면 옮기지 않고 창의 날짜도 그대로. 닫은 뒤에도, 다음 날에도 저절로 옮기지 않는다', async () => {
    const { user, store } = await setup();
    await user.click(screen.getAllByRole('button', { name: '추가' })[0]);
    await user.click(screen.getByRole('menuitem', { name: '일정' }));
    const startDate = (screen.getByLabelText('시작 날짜') as HTMLInputElement).value;
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(screen.getByLabelText('시작 날짜')).toHaveValue(startDate);
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    await user.keyboard('{Escape}');
    await comeBack();
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    at('2026-10-02T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    await user.click(screen.getAllByRole('button', { name: '오늘' })[0]);
    expect(dates(store)).toEqual(['2026-10-02', '2026-10-02']);
  });

  it('모바일 일기 탭에서 쓰던 글이 있으면 옮기지 않고 글이 남는다', async () => {
    const { user, store } = await setup('DAY', 390);
    await user.click(screen.getByRole('tab', { name: '일기' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: '일기 내용' })).toBeEnabled());
    await user.type(screen.getByRole('textbox', { name: '일기 내용' }), '오늘 쓴 글');
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    expect(screen.getByRole('textbox', { name: '일기 내용' })).toHaveValue('오늘 쓴 글');
  });
});

describe('[오늘]·실패·연결 끊김 (D-165)', () => {
  it('이미 오늘을 보고 있어도 [오늘]은 종류마다 한 번씩 다시 받는다', async () => {
    const { user, counts } = await setup();
    const before = counts();
    await user.click(screen.getAllByRole('button', { name: '오늘' })[0]);
    await settle();
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it('자정 직후 [오늘]을 먼저 눌러도 두 번 받지 않는다', async () => {
    const { user, store, counts } = await setup();
    const before = counts();
    at('2026-10-01T00:00:20');
    await user.click(screen.getAllByRole('button', { name: '오늘' })[0]);
    await comeBack();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it('다시 받기에 실패하면 이전 자료를 지우지 않고 안내한다', async () => {
    const { user, store, setFail } = await setup();
    setFail(true);
    await user.click(screen.getAllByRole('button', { name: '오늘' })[0]);
    await waitFor(() => expect(JSON.stringify(store.getState().notice)).toContain('잠시 후 다시 시도해 주세요.'));
    expect(screen.getAllByRole('button', { name: /회의/ }).length).toBeGreaterThan(0);
    expect(within(sidebar()).getByText('D-3')).toBeInTheDocument();
    expect(within(sidebar()).getByText('남은 일')).toBeInTheDocument();
  });

  it('계정을 확인하느라 화면을 가린 동안에는 기다렸다가, 풀리면 옮기고 한 번 받는다 (D-162, #558)', async () => {
    const { store, counts } = await setup();
    const before = counts();
    act(() => void store.dispatch(hideNotices(true)));
    at('2026-10-01T09:00:00');
    await comeBack();
    expect(dates(store)).toEqual(['2026-09-30', '2026-09-30']);
    expect(counts()).toEqual(before);
    act(() => void store.dispatch(hideNotices(false)));
    await settle();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });

  it('연결이 끊긴 채 날이 바뀌면 연결이 돌아왔을 때 옮기고 받는다', async () => {
    const { store, counts } = await setup();
    const before = counts();
    online = false;
    at('2026-10-01T00:00:20');
    await comeBack();
    expect(counts()).toEqual(before);
    expect(screen.getAllByRole('button', { name: /회의/ }).length).toBeGreaterThan(0);
    online = true;
    fireEvent(window, new Event('online'));
    await settle();
    expect(dates(store)).toEqual(['2026-10-01', '2026-10-01']);
    expect(counts().map((count, i) => count - before[i])).toEqual([1, 1, 1, 1, 1]);
  });
});
