import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setResizeWidth } from '@/test/viewport';
import { openDayView } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { makeStore } from '@store/store';

import CalendarDaily from './CalendarDaily';

/**
 * PC 일간 오른쪽 날짜별 일정 목록 (D-131·132·135, #449 승인 b35cef0 design/screens/day-list.html, 규칙 v1.7)
 * 테스트의 ResizeObserver 폭 기본 800px = 시간표 504px + 목록 280px + 간격 16px → 펼침
 */
const SCHEDULES = [
  schedule({ id: 1, title: '연차', allDay: true, start: '2026-09-25T00:00:00', end: '2026-09-25T23:59:59', categoryId: 3 }),
  schedule({ id: 2, title: '팀 미팅', start: '2026-09-25T10:00:00', end: '2026-09-25T11:00:00', categoryId: 3 }),
  schedule({ id: 3, title: '밤샘 배포', start: '2026-09-24T22:00:00', end: '2026-09-25T01:00:00', categoryId: 2 }),
];
const TODOS = [todo({ id: 7, title: '자료 정리', time: { start: '12:00', durationMinutes: 60 }, categoryId: 2 })];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 9, 0));
});
afterEach(() => vi.useRealTimers());

const setup = async ({
  variant = 'pc' as 'pc' | 'mobile',
  schedules = () => json(200, SCHEDULES),
  todos = TODOS,
  patchTodo = (body: unknown) => json(200, { ...TODOS[0], ...(body as object) }),
} = {}) => {
  const api = mockApi({
    'GET /schedules': schedules,
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, todos),
    'PATCH /todos/7': (req) => patchTodo(req.body),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  store.dispatch(openDayView('2026-09-25'));
  const onOpenSchedule = vi.fn();
  const onOpenTodo = vi.fn();
  const view = renderWithStore(<CalendarDaily variant={variant} onOpenSchedule={onOpenSchedule} onOpenTodo={onOpenTodo} />, { store });
  return { api, onOpenSchedule, onOpenTodo, ...view };
};

const list = () => screen.getByRole('complementary', { name: '9월 25일 (금) 일정' });
const queryList = () => screen.queryByRole('complementary', { name: '9월 25일 (금) 일정' });
const rows = () => within(list()).getAllByRole('listitem');

describe('PC 일간 날짜별 일정 목록 (D-131·132)', () => {
  it('시간표 오른쪽에 그날 일정·시간 지정 Todo를 순서대로: 종일·이어진 일정(먼저 시작한 것부터) → 시작 시각', async () => {
    await setup();
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining('밤샘 배포'),
      expect.stringContaining('연차'),
      expect.stringContaining('팀 미팅'),
      expect.stringContaining('자료 정리'),
    ]);
  });

  it('일정은 제목·시간(종일은 "종일")·카테고리 이름, 여러 날은 AgendaRows 표기 그대로 (D-132·135)', async () => {
    await setup();
    await waitFor(() => expect(rows()).toHaveLength(4));
    const [carried, allDay, meeting] = rows();
    expect(within(allDay).getByText('종일')).toBeInTheDocument();
    expect(within(allDay).getByText('업무')).toBeInTheDocument();
    expect(within(carried).getByText('계속–01:00')).toBeInTheDocument();
    expect(within(carried).getByText('공부')).toBeInTheDocument();
    expect(within(meeting).getByText('10:00–11:00')).toBeInTheDocument();
  });

  it('일정을 누르면 상세(수정 창)를 연다', async () => {
    const { user, onOpenSchedule } = await setup();
    await waitFor(() => expect(rows()).toHaveLength(4));
    await user.click(within(list()).getByRole('button', { name: /팀 미팅/ }));
    expect(onOpenSchedule).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });

  it('Todo는 체크 칸과 상세가 나뉜다: 제목을 누르면 Todo 창, 체크는 완료만 바꿔 시간표 블록에도 반영 (D-132)', async () => {
    const { user, api, onOpenTodo } = await setup();
    await waitFor(() => expect(rows()).toHaveLength(4));
    const row = rows()[3];
    await user.click(within(row).getByRole('button', { name: /자료 정리/ }));
    expect(onOpenTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));

    const check = within(row).getByRole('checkbox', { name: '자료 정리 완료' });
    expect(check).not.toBeChecked();
    await user.click(check);
    await waitFor(() => expect(api.calls('PATCH /todos/7')).toHaveLength(1));
    expect(api.calls('PATCH /todos/7')[0].body).toEqual({ completed: true });
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    expect(check).toBeChecked();
    expect(within(row).getByText('완료')).toBeInTheDocument();
    const block = within(screen.getByRole('group', { name: /\) 시간표$/ }));
    expect(block.getByRole('checkbox', { name: /자료 정리/ })).toBeChecked();
  });

  it('Todo 완료 저장에 실패하면 체크를 이전 상태로 되돌린다', async () => {
    const { user } = await setup({ patchTodo: () => problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') });
    await waitFor(() => expect(rows()).toHaveLength(4));
    const check = within(rows()[3]).getByRole('checkbox', { name: '자료 정리 완료' });
    await user.click(check);
    await waitFor(() => expect(check).not.toBeChecked());
  });

  it('그날 일정이 없으면 "이날 일정이 없어요."', async () => {
    await setup({ schedules: () => json(200, []), todos: [] });
    expect(await within(list()).findByText('이날 일정이 없어요.')).toBeInTheDocument();
    expect(within(list()).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('읽기 실패: 목록에 안내 + [다시 시도] → 시간표와 목록을 함께 다시 받는다 (D-135)', async () => {
    let fail = true;
    const { user, api } = await setup({
      schedules: () => (fail ? problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') : json(200, SCHEDULES)),
    });
    expect(await within(list()).findByText('일정을 불러오지 못했어요. 다시 시도해 주세요.')).toBeInTheDocument();
    const todoCalls = api.calls('GET /todos').length;
    fail = false;
    await user.click(within(list()).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(api.calls('GET /schedules')).toHaveLength(2);
    expect(api.calls('GET /todos').length).toBeGreaterThan(todoCalls);
    expect(within(screen.getByRole('group', { name: /\) 시간표$/ })).getByRole('button', { name: /팀 미팅/ })).toBeInTheDocument();
  });
});

describe('목록 접기·펼치기 (D-135)', () => {
  it('[일정 목록 접기] → 목록이 닫히고 시간표 오른쪽 위 [일정 목록 펼치기]에 초점, 다시 펼치면 [접기]에 초점', async () => {
    const { user } = await setup();
    const collapse = within(list()).getByRole('button', { name: '일정 목록 접기' });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await user.click(collapse);
    expect(queryList()).not.toBeInTheDocument();
    const expand = screen.getByRole('button', { name: '일정 목록 펼치기' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(expand).toHaveFocus();

    await user.click(expand);
    expect(list()).toBeInTheDocument();
    expect(within(list()).getByRole('button', { name: '일정 목록 접기' })).toHaveFocus();
  });

  it('시간표가 480px보다 좁아지는 폭이면 접어서 시작하고, 사용자가 펼칠 수 있다', async () => {
    setResizeWidth(700); // 700 - 296 = 404px
    const { user } = await setup();
    expect(queryList()).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '일정 목록 펼치기' }));
    expect(list()).toBeInTheDocument();
  });

  it('펼쳐 둔 채 공간이 부족해지면(사이드바 열기·창 줄임) 겹치지 않게 접는다', async () => {
    await setup();
    expect(list()).toBeInTheDocument();
    act(() => setResizeWidth(700));
    expect(queryList()).not.toBeInTheDocument();
    // 자동으로 접힌 것은 공간이 다시 넓어지면 펼친다
    act(() => setResizeWidth(900));
    expect(list()).toBeInTheDocument();
  });

  it('사용자가 직접 접은 목록은 공간이 넓어졌다는 이유만으로 다시 펼치지 않는다', async () => {
    const { user } = await setup();
    await user.click(within(list()).getByRole('button', { name: '일정 목록 접기' }));
    act(() => setResizeWidth(700));
    act(() => setResizeWidth(1200));
    expect(queryList()).not.toBeInTheDocument();
  });

  it('좁은 폭에서 사용자가 펼친 뒤 더 좁아지지 않으면 그대로 둔다', async () => {
    setResizeWidth(700);
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: '일정 목록 펼치기' }));
    act(() => setResizeWidth(690));
    expect(list()).toBeInTheDocument();
  });
});

describe('모바일 일간은 바꾸지 않는다 (D-135)', () => {
  it('모바일에는 오른쪽 목록·접기 버튼이 없다', async () => {
    await setup({ variant: 'mobile' });
    await screen.findAllByRole('tab');
    expect(queryList()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '일정 목록 펼치기' })).not.toBeInTheDocument();
  });
});
