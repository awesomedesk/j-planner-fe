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
  const onOpenSchedule = vi.fn();
  const View = view === '일간' ? CalendarDaily : CalendarWeekly;
  const { user } = renderWithStore(<View variant={variant} onOpenSchedule={onOpenSchedule} onOpenTodo={onOpenTodo} onAddAt={onAddAt} />, { store });
  const column = screen.getByRole('group', { name: '9월 25일 (금) 시간표' });
  const title = await within(column).findByRole('button', { name: /기획서 초안 Todo/ });
  await within(column).findByRole('button', { name: /팀 회의/ });
  const checkbox = within(column).getByRole('checkbox', { name: '기획서 초안 완료' });
  return { api, user, onAddAt, onOpenTodo, onOpenSchedule, column, title, checkbox, block: title.closest('[data-todo-block]') as HTMLElement };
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
  it('Todo 블록의 띠·여백을 누르면 빠른 추가가 아니라 수정 창, 초점은 제목 버튼에 (#537)', async () => {
    const { user, block, title, onAddAt, onOpenTodo } = await setup(view, variant);
    await user.click(block);
    expect(onAddAt).not.toHaveBeenCalled();
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    expect(onOpenTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    // 창을 닫으면 DialogFrame이 이 자리로 초점을 돌려준다
    expect(title).toHaveFocus();
  });

  it('체크칸 둘레의 완료 영역을 누르면 한 번만 완료, 수정 창·빠른 추가는 열리지 않는다 (D-152·154, #537)', async () => {
    const { api, user, checkbox, onAddAt, onOpenTodo } = await setup(view, variant);
    await user.click(checkbox.closest('label') as HTMLElement);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(api.calls('PATCH /todos/:id').map((call) => call.body)).toEqual([{ completed: true }]);
    expect(onAddAt).not.toHaveBeenCalled();
    expect(onOpenTodo).not.toHaveBeenCalled();
  });

  it('제목은 키보드로도 한 번만 수정 창', async () => {
    const { user, title, onOpenTodo } = await setup(view, variant);
    title.focus();
    await user.keyboard('{Enter}');
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
  });

  it('제목은 수정 창, 체크칸은 완료 그대로', async () => {
    const { api, user, title, checkbox, onAddAt, onOpenTodo } = await setup(view, variant);
    await user.click(title);
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    await user.click(checkbox);
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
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
  it.each(['체크칸', '완료 영역', '띠·여백', '제목'] as const)('Todo %s에서 시작한 끌기는 빈 시간에서 놓아도 빠른 추가가 아니다', async (part) => {
    const { block, checkbox, title, column, onAddAt } = await setup(view, 'pc');
    const from = { 체크칸: checkbox, '완료 영역': checkbox.closest('label') as HTMLElement, '띠·여백': block, 제목: title }[part];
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

describe.each(['주간', '일간'] as const)('터치가 블록 가장자리에 닿았는데 브라우저가 옆 날짜 칸을 누른 것으로 옮길 때: %s mobile (#537)', (view) => {
  /** 실제로 닿은 자리의 요소를 정하고, 브라우저가 옮긴 대상(날짜 칸)에 pointerdown·click을 보낸다 */
  const tapMovedTo = (column: HTMLElement, touched: Element | null) => {
    const original = document.elementFromPoint;
    document.elementFromPoint = () => touched;
    fireEvent.pointerDown(column, { clientX: 266, clientY: 505, pointerType: 'touch' });
    fireEvent.click(column, { clientX: 260, clientY: 505 });
    document.elementFromPoint = original;
  };

  it('빠른 추가가 아니라 닿은 Todo·일정을 연다', async () => {
    const { column, block, onAddAt, onOpenTodo, onOpenSchedule } = await setup(view, 'mobile');
    tapMovedTo(column, block);
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    tapMovedTo(column, within(column).getByRole('button', { name: /팀 회의/ }));
    expect(onOpenSchedule).toHaveBeenCalledTimes(1);
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it('빈 시간에 닿았으면 그대로 빠른 추가', async () => {
    const { column, onAddAt, onOpenTodo } = await setup(view, 'mobile');
    tapMovedTo(column, column);
    expect(onAddAt).toHaveBeenCalledTimes(1);
    expect(onOpenTodo).not.toHaveBeenCalled();
  });
});

describe.each(['주간', '일간'] as const)('터치가 닿은 곳과 브라우저가 누른 것으로 고른 곳이 다를 때의 Todo 완료: %s mobile (D-152·154, #537)', (view) => {
  const original = document.elementFromPoint;
  afterEach(() => {
    document.elementFromPoint = original;
  });
  /** touched에 닿았는데 브라우저는 chosen을 누른 것으로 고른다 */
  const tap = (touched: Element, chosen: Element) => {
    document.elementFromPoint = () => touched;
    fireEvent.pointerDown(chosen, { clientX: 20, clientY: 505, pointerType: 'touch' });
    fireEvent.click(chosen, { clientX: 24, clientY: 505, detail: 1 });
  };

  it.each(['체크칸', '완료 영역'] as const)('띠에 닿았는데 %s을 고르면 완료는 그대로, 수정 창만 한 번', async (chosen) => {
    const { api, block, checkbox, onAddAt, onOpenTodo } = await setup(view, 'mobile');
    tap(block, chosen === '체크칸' ? checkbox : (checkbox.closest('label') as HTMLElement));
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
    expect(checkbox).not.toBeChecked();
    expect(api.calls('PATCH /todos/:id')).toHaveLength(0);
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it.each(['체크칸', '완료 영역'] as const)('%s에 바로 닿으면 한 번만 완료', async (part) => {
    const { api, checkbox, onOpenTodo } = await setup(view, 'mobile');
    const target = part === '체크칸' ? checkbox : (checkbox.closest('label') as HTMLElement);
    tap(target, target);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(api.calls('PATCH /todos/:id').map((call) => call.body)).toEqual([{ completed: true }]);
    expect(onOpenTodo).not.toHaveBeenCalled();
  });

  it.each(['체크칸', '완료 영역'] as const)('%s에 닿았는데 제목을 고르면 수정 창이 아니라 한 번만 완료', async (part) => {
    const { api, title, checkbox, onOpenTodo } = await setup(view, 'mobile');
    tap(part === '체크칸' ? checkbox : (checkbox.closest('label') as HTMLElement), title);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(api.calls('PATCH /todos/:id').map((call) => call.body)).toEqual([{ completed: true }]);
    expect(onOpenTodo).not.toHaveBeenCalled();
  });

  it('빈 시간에 닿았는데 체크칸을 고르면 완료가 아니라 닿은 시간의 빠른 추가', async () => {
    const { api, checkbox, column, onAddAt, onOpenTodo } = await setup(view, 'mobile');
    tap(column, checkbox);
    expect(onAddAt).toHaveBeenCalledTimes(1);
    expect(api.calls('PATCH /todos/:id')).toHaveLength(0);
    expect(onOpenTodo).not.toHaveBeenCalled();
  });

  it('다른 일정에 닿았는데 체크칸을 고르면 닿은 일정을 연다', async () => {
    const { api, checkbox, column, onOpenTodo, onOpenSchedule } = await setup(view, 'mobile');
    tap(within(column).getByRole('button', { name: /팀 회의/ }), checkbox);
    expect(onOpenSchedule).toHaveBeenCalledTimes(1);
    expect(onOpenTodo).not.toHaveBeenCalled();
    expect(api.calls('PATCH /todos/:id')).toHaveLength(0);
  });

  it('띠를 터치한 뒤 키보드로 체크칸을 누르면 그대로 완료', async () => {
    const { api, user, block, checkbox, onOpenTodo } = await setup(view, 'mobile');
    tap(block, checkbox);
    checkbox.focus();
    await user.keyboard(' ');
    await waitFor(() => expect(api.calls('PATCH /todos/:id')).toHaveLength(1));
    expect(onOpenTodo).toHaveBeenCalledTimes(1);
  });
});
