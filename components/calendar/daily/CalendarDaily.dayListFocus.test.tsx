import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Schedule, Todo } from '@/types/api';
import { CATEGORIES, schedule, todo } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { useAppDispatch } from '@/app/hooks';
import ScheduleFormDialog from '@components/schedule/form/ScheduleFormDialog';
import TodoFormDialog from '@components/todo/form/TodoFormDialog';
import { openDayView } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { refreshSchedules } from '@store/slices/scheduleSlice';
import { refreshTodos } from '@store/slices/todoSlice';
import { makeStore } from '@store/store';

import CalendarDaily from './CalendarDaily';

/**
 * PC 일간 날짜별 목록 → 상세 창을 닫으면 원래 목록 항목으로 초점 복귀 (D-135, #462 확인 방법 3 · PO 검수 7557364980)
 * AppShell처럼 목록에서 고른 일정·Todo로 실제 수정 창을 연다
 */
const SCHEDULES = [schedule({ id: 2, title: '점심 약속', start: '2026-09-25T12:00:00', end: '2026-09-25T13:00:00', categoryId: 3 })];
const TODOS = [todo({ id: 7, title: '책 읽기', time: { start: '15:00', durationMinutes: 60 }, categoryId: 2 })];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 9, 0));
});
afterEach(() => vi.useRealTimers());

function Harness() {
  const dispatch = useAppDispatch();
  const [openSchedule, setOpenSchedule] = useState<Schedule | null>(null);
  const [openTodo, setOpenTodo] = useState<Todo | null>(null);
  return (
    <>
      <CalendarDaily variant="pc" onOpenSchedule={setOpenSchedule} onOpenTodo={setOpenTodo} />
      {openSchedule && (
        <ScheduleFormDialog
          target={{ mode: 'edit', schedule: openSchedule }}
          categories={CATEGORIES}
          onClose={() => setOpenSchedule(null)}
          onSaved={() => {
            // AppShell closeScheduleForm(true)와 같이 닫고 다시 받는다
            setOpenSchedule(null);
            void dispatch(refreshSchedules());
          }}
        />
      )}
      {openTodo && (
        <TodoFormDialog
          target={{ mode: 'edit', todo: openTodo }}
          categories={CATEGORIES}
          onClose={() => setOpenTodo(null)}
          onSaved={() => {
            // AppShell closeTodoForm과 같이 닫고 다시 받는다
            setOpenTodo(null);
            void dispatch(refreshTodos());
          }}
        />
      )}
    </>
  );
}

const setup = async () => {
  let schedules = SCHEDULES;
  let todos = TODOS;
  const api = mockApi({
    'GET /schedules': () => json(200, schedules),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, todos),
    'PATCH /schedules/2': (req) => {
      schedules = [{ ...SCHEDULES[0], ...(req.body as object) }];
      return json(200, schedules[0]);
    },
    'PATCH /todos/7': (req) => {
      todos = [{ ...TODOS[0], ...(req.body as object) }];
      return json(200, todos[0]);
    },
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  store.dispatch(openDayView('2026-09-25'));
  const view = renderWithStore(<Harness />, { store });
  const list = within(screen.getByRole('complementary', { name: '9월 25일 (금) 일정' }));
  await waitFor(() => expect(list.getAllByRole('listitem')).toHaveLength(2));
  return { list, api, ...view };
};

describe('일간 목록 상세 창 닫으면 초점 복귀 (D-135, #462)', () => {
  it('일정: 목록 버튼에서 Enter → 일정 수정 → Esc로 닫으면 그 목록 버튼에 초점', async () => {
    const { user, list } = await setup();
    const item = list.getByRole('button', { name: /점심 약속/ });
    item.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: '일정 수정' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 수정' })).not.toBeInTheDocument());
    expect(item).toHaveFocus();
  });

  it('일정: [닫기] 버튼을 눌러 닫아도 그 목록 버튼에 초점', async () => {
    const { user, list } = await setup();
    const item = list.getByRole('button', { name: /점심 약속/ });
    await user.click(item);
    const dialog = await screen.findByRole('dialog', { name: '일정 수정' });
    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: '일정 수정' })).not.toBeInTheDocument();
    expect(item).toHaveFocus();
  });

  it('Todo: 목록 제목 버튼에서 Enter → Todo 수정 → Esc로 닫으면 그 제목 버튼에 초점', async () => {
    const { user, list } = await setup();
    const item = list.getByRole('button', { name: /책 읽기/ });
    item.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Todo 수정' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Todo 수정' })).not.toBeInTheDocument());
    expect(item).toHaveFocus();
  });

  it('Todo: [닫기] 버튼을 눌러 닫아도 그 제목 버튼에 초점', async () => {
    const { user, list } = await setup();
    const item = list.getByRole('button', { name: /책 읽기/ });
    await user.click(item);
    const dialog = await screen.findByRole('dialog', { name: 'Todo 수정' });
    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: 'Todo 수정' })).not.toBeInTheDocument();
    expect(item).toHaveFocus();
  });

  it('일정: 수정해서 저장에 성공하면 목록을 다시 받은 뒤에도 같은 목록 버튼이 남고 초점이 돌아온다 (#462 PO 7621362479)', async () => {
    const { user, list, api } = await setup();
    const item = list.getByRole('button', { name: /점심 약속/ });
    item.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: '일정 수정' });
    const title = within(dialog).getByRole('textbox', { name: /제목/ });
    await user.clear(title);
    await user.type(title, '점심 약속 변경');
    await user.click(within(dialog).getAllByRole('button', { name: '저장' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 수정' })).not.toBeInTheDocument());
    await waitFor(() => expect(api.calls('GET /schedules').length).toBeGreaterThan(1));
    await waitFor(() => expect(list.getByRole('button', { name: /점심 약속 변경/ })).toBe(item));
    expect(item).toHaveFocus();
    expect(list.getAllByRole('listitem')).toHaveLength(2);
  });

  it('Todo: 수정해서 저장에 성공하면 목록을 다시 받은 뒤에도 같은 제목 버튼이 남고 초점이 돌아온다 (#462 PO 7621362479)', async () => {
    const { user, list, api } = await setup();
    const item = list.getByRole('button', { name: /책 읽기/ });
    item.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Todo 수정' });
    const title = within(dialog).getByRole('textbox', { name: /제목/ });
    await user.clear(title);
    await user.type(title, '책 읽기 변경');
    await user.click(within(dialog).getAllByRole('button', { name: '저장' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Todo 수정' })).not.toBeInTheDocument());
    await waitFor(() => expect(api.calls('GET /todos').length).toBeGreaterThan(1));
    await waitFor(() => expect(list.getByRole('button', { name: /책 읽기 변경/ })).toBe(item));
    expect(item).toHaveFocus();
    expect(list.getAllByRole('listitem')).toHaveLength(2);
  });
});
