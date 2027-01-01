import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import { setViewMode } from '@store/slices/calendarSlice';
import { fetchCategories } from '@store/slices/categorySlice';
import { selectNotices } from '@store/slices/noticeSlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

afterEach(() => vi.useRealTimers());

const setup = async (width: number, viewMode: 'MONTH' | 'DAY') => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 20));
  setViewportWidth(width);
  const todos: unknown[] = [];
  const api = mockApi({
    'GET /schedules': () => json(200, []),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, todos),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, []),
    'GET /dday-marks': () => json(200, []),
    'GET /diaries': () => json(200, []),
    'POST /todos': (req) => {
      const created = { id: 70, categoryId: 1, completed: false, completedAt: null, overdue: false, position: 1, ...(req.body as object) };
      todos.push(created);
      return json(201, created);
    },
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  store.dispatch(setViewMode(viewMode));
  return { api, ...renderWithStore(<AppShell />, { store }) };
};
type View = Awaited<ReturnType<typeof setup>>;

const cellOf = (label: string) => screen.getByRole('button', { name: label }).parentElement!.parentElement as HTMLElement;
const quickAdd = () => within(screen.getByRole('dialog', { name: '빠른 추가' }));
const ringed = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-quick-add-slot]'))
    .filter((cell) => cell.style.boxShadow.includes('--tp-mark'))
    .map((cell) => within(cell).getAllByRole('button')[0].getAttribute('aria-label'));
const noticesOf = ({ store }: View) => selectNotices(store.getState()).map((notice) => notice.message);

describe('월간의 빠른 추가 Todo (D-167, #549)', () => {
  it('점선 표식 대신 팝업의 날짜 한 칸에만 테두리. 오늘이어도 보이고, 닫으면 되돌린다', async () => {
    const view = await setup(1440, 'MONTH');
    const { user } = view;
    await user.click(cellOf('9월 10일 (목)'));
    await user.dblClick(cellOf('9월 23일 (수)'));
    expect(screen.getByTestId('month-quick-add-draft')).toBeInTheDocument();
    await user.click(quickAdd().getByRole('button', { name: 'Todo' }));
    expect(screen.queryByTestId('month-quick-add-draft')).not.toBeInTheDocument();
    expect(ringed()).toEqual(['9월 23일 (수)']);
    // 오늘(25일)로 옮겨도 테두리가 보인다
    await user.click(quickAdd().getByRole('button', { name: '날짜 9월 23일 (수)' }));
    await user.click(within(screen.getByRole('dialog', { name: '날짜 선택' })).getByRole('button', { name: /9월 25일/ }));
    expect(ringed()).toEqual(['9월 25일 (금)']);
    const selected = view.store.getState().calendar.selectedDate;
    await user.click(quickAdd().getByRole('button', { name: '취소' }));
    expect(ringed()).toEqual([`9월 ${Number(selected.slice(8))}일 (${selected.endsWith('23') ? '수' : '목'})`]);
  });

  it('저장하면 닫고 어느 날에 담겼는지 알린다. Todo를 다시 받고 일정은 만들지 않는다', async () => {
    const view = await setup(1440, 'MONTH');
    const { user, api } = view;
    await user.dblClick(cellOf('9월 23일 (수)'));
    await user.click(quickAdd().getByRole('button', { name: 'Todo' }));
    const before = api.calls('GET /todos').length;
    await user.type(quickAdd().getByRole('textbox', { name: '제목' }), '장보기{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '빠른 추가' })).not.toBeInTheDocument());
    expect(api.calls('POST /todos').map((call) => call.body)).toEqual([
      { title: '장보기', type: 'DAY', startDate: '2026-09-23', endDate: '2026-09-23', time: null, color: null },
    ]);
    expect(noticesOf(view)).toEqual(['9월 23일 Todo에 추가했어요']);
    await waitFor(() => expect(api.calls('GET /todos').length).toBeGreaterThan(before));
  });

  it("'자세히 입력' → Todo 창에 쓴 값. 쓴 것이 없으면 닫을 때 묻지 않는다", async () => {
    const { user } = await setup(1440, 'MONTH');
    const openDetail = async (text: string) => {
      await user.dblClick(cellOf('9월 23일 (수)'));
      await user.click(quickAdd().getByRole('button', { name: 'Todo' }));
      if (text) await user.type(quickAdd().getByRole('textbox', { name: '제목' }), text);
      await user.click(quickAdd().getByRole('button', { name: '자세히 입력' }));
      return within(screen.getByRole('dialog', { name: 'Todo 추가' }));
    };
    const empty = await openDetail('');
    expect(empty.getByLabelText('날짜')).toHaveValue('2026-09-23');
    expect(empty.getByRole('switch', { name: '시간 지정' })).not.toBeChecked();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Todo 추가' })).not.toBeInTheDocument();
    const written = await openDetail('장보기');
    expect(written.getByLabelText('제목')).toHaveValue('장보기');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog', { name: '작성을 취소할까요?' })).toBeInTheDocument();
  });
});

describe.each([1440, 390])('일간의 빠른 추가 Todo (D-167, #549) — %s', (width) => {
  const openSlot = async () => {
    const view = await setup(width, 'DAY');
    const slot = await waitFor(() => document.querySelector<HTMLElement>('[data-quick-add-slot]') as HTMLElement);
    fireEvent.click(slot, { clientX: 10, clientY: 10 });
    await view.user.click(quickAdd().getByRole('button', { name: 'Todo' }));
    return view;
  };

  it('시간이 있으면 시간표에 나타나므로 따로 알리지 않고, 끄면 점선 블록이 사라지고 저장 뒤 알린다', async () => {
    const view = await openSlot();
    const { user } = view;
    expect(document.querySelector('[data-draft]')).not.toBeNull();
    await user.type(quickAdd().getByRole('textbox', { name: '제목' }), '운동{Enter}');
    await waitFor(() => expect(document.querySelector('[data-todo-block]')).toHaveTextContent('운동'));
    expect(noticesOf(view)).toEqual([]);
    view.unmount();

    const second = await openSlot();
    await second.user.click(quickAdd().getByRole('switch', { name: '시간 지정' }));
    expect(document.querySelector('[data-draft]')).toBeNull();
    await second.user.type(quickAdd().getByRole('textbox', { name: '제목' }), '장보기{Enter}');
    await waitFor(() => expect(noticesOf(second)).toEqual(['9월 25일 Todo에 추가했어요']));
    await act(async () => undefined);
  });
});
