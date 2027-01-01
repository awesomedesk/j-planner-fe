import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { openDayView, selectDate, setViewMode } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { makeStore } from '@store/store';

import CalendarDaily from '../daily/CalendarDaily';
import CalendarWeekly from '../weekly/CalendarWeekly';

const DATE = '2026-09-25';
const TODO = todo({ id: 1, title: '기획서 초안', startDate: DATE, endDate: DATE, time: { start: '11:00', durationMinutes: 90 }, categoryId: 3 });
const SCHEDULE = schedule({ id: 2, title: '팀 회의', start: `${DATE}T16:00:00`, end: `${DATE}T17:00:00`, categoryId: 3 });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 8, 25, 14, 30));
});
afterEach(() => vi.useRealTimers());

const setup = async (view: '주간' | '일간', variant: 'pc' | 'mobile') => {
  const api = mockApi({
    'GET /schedules': () => json(200, [SCHEDULE]),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, [TODO]),
    'PATCH /todos/:id': (req) => json(200, { ...TODO, ...(req.body as object) }),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  if (view === '일간') store.dispatch(openDayView(DATE));
  else {
    store.dispatch(selectDate(DATE));
    store.dispatch(setViewMode('WEEK'));
  }
  const onAddAt = vi.fn();
  const onOpenTodo = vi.fn();
  const View = view === '일간' ? CalendarDaily : CalendarWeekly;
  const { user } = renderWithStore(<View variant={variant} onOpenSchedule={vi.fn()} onOpenTodo={onOpenTodo} onAddAt={onAddAt} />, { store });
  const column = screen.getByRole('group', { name: '9월 25일 (금) 시간표' });
  const title = await within(column).findByRole('button', { name: /기획서 초안 Todo/ });
  await within(column).findByRole('button', { name: /팀 회의/ });
  const checkbox = within(column).getByRole('checkbox', { name: '기획서 초안 완료' });
  return { api, user, onAddAt, onOpenTodo, column, title, checkbox, block: title.closest('[data-todo-block]') as HTMLElement };
};

/** 마우스로 from을 누른 채 60px 내려가 to 위에서 놓는다. 브라우저는 누른 곳과 놓은 곳을 함께 담은 요소(clickOn)에 click을 보낸다 */
const drag = (from: Element, clickOn: Element) => {
  fireEvent.pointerDown(from, { clientY: 540, button: 0, pointerType: 'mouse' });
  fireEvent.pointerMove(window, { clientY: 600, pointerType: 'mouse' });
  const isCreating = screen.queryByTestId('draft-block') !== null;
  fireEvent.pointerUp(window, { clientY: 600, pointerType: 'mouse' });
  fireEvent.click(clickOn, { clientY: 600 });
  return { isCreating };
};

describe.each([
  ['주간', 'pc'],
  ['주간', 'mobile'],
  ['일간', 'pc'],
  ['일간', 'mobile'],
] as const)('블록 위에서 시작한 입력은 빠른 추가가 아니다: %s %s (US-10·15, D-053, #527)', (view, variant) => {
  it('Todo 블록의 띠·여백을 눌러도 빠른 추가가 열리지 않는다', async () => {
    const { user, block, onAddAt, onOpenTodo } = await setup(view, variant);
    await user.click(block);
    expect(onAddAt).not.toHaveBeenCalled();
    expect(onOpenTodo).not.toHaveBeenCalled();
  });

  it('제목은 수정 창, 체크칸은 완료 그대로', async () => {
    const { api, user, title, checkbox, onAddAt, onOpenTodo } = await setup(view, variant);
    await user.click(title);
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    await user.click(checkbox);
    await waitFor(() => expect(api.calls('PATCH /todos/:id')).toHaveLength(1));
    expect(api.calls('PATCH /todos/:id')[0].body).toEqual({ completed: true });
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it('블록을 누른 뒤에도 빈 시간을 누르면 빠른 추가', async () => {
    const { user, block, column, onAddAt } = await setup(view, variant);
    await user.click(block);
    await user.click(column);
    expect(onAddAt).toHaveBeenCalledTimes(1);
  });
});

describe.each(['주간', '일간'] as const)('PC 끌기의 시작 자리: %s (D-053, #527)', (view) => {
  it.each(['체크칸', '띠·여백', '제목'] as const)('Todo %s에서 시작한 끌기는 빈 시간에서 놓아도 빠른 추가가 아니다', async (part) => {
    const { block, checkbox, title, column, onAddAt } = await setup(view, 'pc');
    const from = { 체크칸: checkbox, '띠·여백': block, 제목: title }[part];
    expect(drag(from, column).isCreating).toBe(false);
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it('일정 블록에서 시작해 빈 시간에서 놓아도 빠른 추가가 아니다', async () => {
    const { column, onAddAt } = await setup(view, 'pc');
    drag(within(column).getByRole('button', { name: /팀 회의/ }), column);
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it('빈 시간에서 시작하면 Todo 블록 위에서 놓아도 그 길이로 만든다', async () => {
    const { column, onAddAt } = await setup(view, 'pc');
    expect(drag(column, column).isCreating).toBe(true);
    expect(onAddAt).toHaveBeenCalledTimes(1);
    expect(onAddAt.mock.calls[0][0]).toHaveProperty('durationMinutes');
  });

  it('제목을 누른 뒤 바깥 누르기 층이 넘긴 click(누름 없이 click만)도 빈 시간이면 받는다 (Q7)', async () => {
    const { user, title, column, onAddAt } = await setup(view, 'pc');
    await user.click(title);
    fireEvent.pointerDown(document.body);
    fireEvent.click(column, { clientY: 300 });
    expect(onAddAt).toHaveBeenCalledTimes(1);
  });
});
