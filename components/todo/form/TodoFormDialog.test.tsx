import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Todo } from '@/types/api';
import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { pressTwice, submitAgain } from '@/test/submitTwice';
import { setTime, timeValue } from '@/test/time';

import { applySettings } from '@store/slices/settingsSlice';
import { fetchDayTodos } from '@store/slices/todoSlice';
import { makeStore } from '@store/store';

import TodoFormDialog from './TodoFormDialog';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 24, 14, 17)); // 9/24(목) 14:17
});
afterEach(() => vi.useRealTimers());

const TODO: Todo = {
  id: 15,
  title: '기획서 초안',
  type: 'WEEK',
  startDate: '2026-09-20',
  endDate: '2026-09-26',
  time: { start: '11:00', durationMinutes: 90 },
  categoryId: 3,
  color: null,
  completed: false,
  completedAt: null,
  sortOrder: 7,
  overdue: false,
};

const openCreate = (routes: Parameters<typeof mockApi>[0] = {}) => {
  const api = mockApi({ 'POST /todos': (req) => json(201, { id: 50, ...(req.body as object) }), ...routes });
  const handlers = { onSaved: vi.fn(), onDeleted: vi.fn(), onClose: vi.fn() };
  const view = renderWithStore(<TodoFormDialog target={{ mode: 'create', baseDate: '2026-09-24' }} categories={CATEGORIES} {...handlers} />);
  return { api, ...handlers, ...view };
};
const openEdit = (routes: Parameters<typeof mockApi>[0] = {}) => {
  const api = mockApi(routes);
  const handlers = { onSaved: vi.fn(), onDeleted: vi.fn(), onClose: vi.fn() };
  const view = renderWithStore(<TodoFormDialog target={{ mode: 'edit', todo: TODO }} categories={CATEGORIES} {...handlers} />);
  return { api, ...handlers, ...view };
};

const saveButton = () => screen.getAllByRole('button', { name: '저장' })[0];
const typeRadio = (name: string) => within(screen.getByRole('radiogroup', { name: '종류' })).getByRole('radio', { name });

describe('Todo 추가 (US-12, OV-02 · MO-09)', () => {
  it('처음: 하루, 고른 날짜, 시간 지정 꺼짐, 카테고리 미지정, 색 없음', () => {
    openCreate();
    expect(screen.getByRole('dialog', { name: 'Todo 추가' })).toBeInTheDocument();
    expect(typeRadio('하루')).toBeChecked();
    expect(screen.getByLabelText('날짜')).toHaveValue('2026-09-24');
    expect(screen.getByRole('switch', { name: '시간 지정' })).not.toBeChecked();
    expect(screen.queryByLabelText('시작 시간')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '카테고리' })).toHaveDisplayValue('미지정');
    expect(screen.getByRole('button', { name: '색 선택 안 함 (테마 기본색)' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('즐겨찾기·완성도는 "첫 배포 이후" 자리만 (D-008·D-021)', () => {
    openCreate();
    expect(screen.getByText('즐겨찾기').closest('[aria-disabled]')).toHaveTextContent('첫 배포 이후');
    expect(screen.getByText('완성도 (% / 분수)').closest('[aria-disabled]')).toHaveTextContent('첫 배포 이후');
  });

  it('하루 + 시간 지정 → 08-api-design 모양으로 POST', async () => {
    const { api, user, onSaved } = openCreate();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '기획서 초안');
    await user.click(screen.getByRole('switch', { name: '시간 지정' }));
    expect(timeValue(screen, '시작 시간')).toBe('15:00');
    setTime(screen, '종료 시간', '16:30');
    await user.selectOptions(screen.getByRole('combobox', { name: '카테고리' }), '업무');
    await user.click(screen.getByRole('button', { name: '색 #5B5F97' }));
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('POST /todos')[0].body).toEqual({
      title: '기획서 초안',
      type: 'DAY',
      startDate: '2026-09-24',
      endDate: '2026-09-24',
      time: { start: '15:00', durationMinutes: 90 },
      categoryId: 3,
      color: '#5B5F97',
    });
  });

  it('기간: 시작일 ~ 마감일 (기간 동안 매일 박스에, TODO-05)', async () => {
    const { api, user } = openCreate();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '여행 준비');
    await user.click(typeRadio('기간'));
    fireEvent.change(screen.getByLabelText('마감일'), { target: { value: '2026-09-27' } });
    await user.click(saveButton());
    await waitFor(() => expect(api.calls('POST /todos')).toHaveLength(1));
    expect(api.calls('POST /todos')[0].body).toMatchObject({ type: 'PERIOD', startDate: '2026-09-24', endDate: '2026-09-27' });
  });

  it('주 시작 요일 설정이 월요일이면 주간 목표도 월~일 (US-26 SET-01)', async () => {
    const api = mockApi({ 'POST /todos': (req) => json(201, { id: 50, ...(req.body as object) }) });
    const store = makeStore();
    store.dispatch(applySettings({ weekStartDay: 'MON' }));
    const { user } = renderWithStore(
      <TodoFormDialog target={{ mode: 'create', baseDate: '2026-09-24' }} categories={CATEGORIES} onClose={vi.fn()} onSaved={vi.fn()} />,
      { store }
    );
    await user.type(screen.getByRole('textbox', { name: '제목' }), '운동 3번');
    await user.click(typeRadio('주간 목표'));
    expect(screen.getByText('9/21 (월) ~ 9/27 (일)')).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(api.calls('POST /todos')).toHaveLength(1));
    expect(api.calls('POST /todos')[0].body).toMatchObject({ type: 'WEEK', startDate: '2026-09-21', endDate: '2026-09-27' });
  });

  it('주간 목표: 그 주로 맞추고 기간을 보여 준다 (주 시작 일요일, D-041)', async () => {
    const { api, user } = openCreate();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '운동 3번');
    await user.click(typeRadio('주간 목표'));
    expect(screen.getByText('9/20 (일) ~ 9/26 (토)')).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(api.calls('POST /todos')).toHaveLength(1));
    expect(api.calls('POST /todos')[0].body).toMatchObject({ type: 'WEEK', startDate: '2026-09-20', endDate: '2026-09-26' });
  });

  it('월간 목표: 달을 고른다', async () => {
    const { api, user } = openCreate();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '책 2권');
    await user.click(typeRadio('월간 목표'));
    fireEvent.change(screen.getByLabelText('달'), { target: { value: '2026-10' } });
    await user.click(saveButton());
    await waitFor(() => expect(api.calls('POST /todos')).toHaveLength(1));
    expect(api.calls('POST /todos')[0].body).toMatchObject({ type: 'MONTH', startDate: '2026-10-01', endDate: '2026-10-31' });
  });

  it('제목이 비면 요청 없이 안내', async () => {
    const { api, user } = openCreate();
    await user.click(saveButton());
    expect(screen.getByText('제목을 입력하세요')).toBeInTheDocument();
    expect(api.calls('POST /todos')).toHaveLength(0);
  });

  it('서버 VALIDATION_FAILED는 칸 아래에', async () => {
    const { user } = openCreate({
      'POST /todos': () => problem(400, 'VALIDATION_FAILED', '입력값을 확인하세요.', [{ field: 'endDate', message: '마감일을 확인하세요.' }]),
    });
    await user.type(screen.getByRole('textbox', { name: '제목' }), 'a');
    await user.click(saveButton());
    expect(await screen.findByText('마감일을 확인하세요.')).toBeInTheDocument();
  });

  it('입력 중 Esc → "작성을 취소할까요?" (D-037)', async () => {
    const { user } = openCreate();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '보');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog', { name: '작성을 취소할까요?' })).toBeInTheDocument();
  });
});

describe('Todo 수정·삭제 (US-12)', () => {
  it('값이 채워진다: 주간 목표, 시간 11:00~12:30, 업무', () => {
    openEdit();
    expect(screen.getByRole('dialog', { name: 'Todo 수정' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('기획서 초안');
    expect(typeRadio('주간 목표')).toBeChecked();
    expect(timeValue(screen, '시작 시간')).toBe('11:00');
    expect(timeValue(screen, '종료 시간')).toBe('12:30');
    expect(screen.getByRole('combobox', { name: '카테고리' })).toHaveDisplayValue('업무');
  });

  it('제목만 바꾸면 제목만 PATCH (D-042: 예전 주간 Todo도 날짜는 안 보냄)', async () => {
    const { api, user, onSaved } = openEdit({ 'PATCH /todos/:id': (req) => json(200, { ...TODO, ...(req.body as object) }) });
    const title = screen.getByRole('textbox', { name: '제목' });
    await user.clear(title);
    await user.type(title, '기획서 2차');
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('PATCH /todos/:id')[0]).toMatchObject({ path: '/todos/15', body: { title: '기획서 2차' } });
  });

  it('바꾼 것이 없으면 요청 없이 닫힘', async () => {
    const { api, user, onSaved } = openEdit({ 'PATCH /todos/:id': () => json(200, TODO) });
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('PATCH /todos/:id')).toHaveLength(0);
  });

  it('삭제는 두 번 눌러 확인 → DELETE (PC 아래 줄 · 모바일 아래 "Todo 삭제", D-030)', async () => {
    const { api, user, onDeleted } = openEdit({ 'DELETE /todos/:id': () => json(204) });
    expect(screen.getByRole('button', { name: 'Todo 삭제' })).toBeInTheDocument(); // 모바일 본문 아래
    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(screen.getByRole('button', { name: '삭제 확인' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(15));
    expect(api.calls('DELETE /todos/:id')).toHaveLength(1);
  });
});

describe('시간 미지정 Todo에 시간 정하기 (US-18 Q4)', () => {
  const NO_TIME: Todo = { ...TODO, id: 16, title: '장보기', type: 'DAY', startDate: '2026-09-24', endDate: '2026-09-24', time: null };
  const openWithTime = (routes: Parameters<typeof mockApi>[0] = {}) => {
    const api = mockApi(routes);
    const handlers = { onSaved: vi.fn(), onDeleted: vi.fn(), onClose: vi.fn() };
    const view = renderWithStore(
      <TodoFormDialog target={{ mode: 'edit', todo: NO_TIME, withTime: true }} categories={CATEGORIES} {...handlers} />
    );
    return { api, ...handlers, ...view };
  };

  it("수정 창이 '시간 지정'을 켠 채 열리고, 시각은 지금 이후 가장 가까운 정각부터 1시간 (US-12 기본)", () => {
    openWithTime();
    expect(screen.getByRole('dialog', { name: 'Todo 수정' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '시간 지정' })).toBeChecked();
    expect(timeValue(screen, '시작 시간')).toBe('15:00');
    expect(timeValue(screen, '종료 시간')).toBe('16:00');
  });

  it('바로 저장하면 시간만 PATCH → 시간표 블록 (US-18 AC)', async () => {
    const { api, user, onSaved } = openWithTime({ 'PATCH /todos/:id': (req) => json(200, { ...NO_TIME, ...(req.body as object) }) });
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('PATCH /todos/:id')[0]).toMatchObject({ path: '/todos/16', body: { time: { start: '15:00', durationMinutes: 60 } } });
  });

  it("켜 둔 것도 바뀐 내용이라 그냥 닫으면 '작성을 취소할까요?' (D-037)", async () => {
    const { user, onClose } = openWithTime();
    await user.keyboard('{Escape}');
    expect(screen.getByText('작성을 취소할까요?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('수정 창의 완료로 표시·완료 취소 (US-15, D-151, #537)', () => {
  const completeButton = () => screen.getByRole('button', { name: /^완료(로 표시| 취소)$/ });
  const patched = (todo: Todo) => ({ 'PATCH /todos/:id': (req: { body?: unknown }) => json(200, { ...todo, ...(req.body as object) }) });
  const openTodo = (todo: Todo, routes: Parameters<typeof mockApi>[0] = patched(todo), withTime = false) => {
    const api = mockApi(routes);
    const handlers = { onSaved: vi.fn(), onDeleted: vi.fn(), onClose: vi.fn() };
    const view = renderWithStore(<TodoFormDialog target={{ mode: 'edit', todo, withTime }} categories={CATEGORIES} {...handlers} />);
    return { api, ...handlers, ...view };
  };
  const bodies = (api: ReturnType<typeof mockApi>) => api.calls('PATCH /todos/:id').map((call) => call.body);
  /** 응답을 직접 끝낼 때까지 기다리는 요청 */
  const held = () => {
    type Reply = ReturnType<typeof json>;
    let release: (response: Reply) => void = () => undefined;
    const reply = new Promise<Reply>((resolve) => (release = resolve));
    return { reply, release };
  };
  const titleBox = () => screen.getByRole('textbox', { name: '제목' });

  it('새 Todo 창에는 없고, 시간 없는 Todo의 수정 창에도 있다', () => {
    const { unmount } = openCreate();
    expect(screen.queryByRole('button', { name: /^완료/ })).not.toBeInTheDocument();
    unmount();
    openTodo({ ...TODO, time: null });
    expect(completeButton()).toHaveAccessibleName('완료로 표시');
  });

  it('고친 것이 없으면 완료만 저장하고 창을 닫는다', async () => {
    const { api, user, onClose, onSaved } = openTodo(TODO);
    await user.click(completeButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(bodies(api)).toEqual([{ completed: true }]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('완료한 Todo는 완료 취소', async () => {
    const { api, user, onClose } = openTodo({ ...TODO, completed: true });
    expect(completeButton()).toHaveAccessibleName('완료 취소');
    await user.click(completeButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(bodies(api)).toEqual([{ completed: false }]);
  });

  it('고치던 중이면 창·입력을 두고 안내하며 버튼이 바뀐다. 저장하면 고친 칸만 보낸다', async () => {
    const { api, user, onClose, onSaved } = openTodo(TODO);
    await user.type(titleBox(), ' 2차');
    await user.click(completeButton());
    expect(await screen.findByText('완료했어요. 고친 내용은 아직 저장하지 않았어요.')).toHaveAttribute('role', 'status');
    expect(completeButton()).toHaveAccessibleName('완료 취소');
    expect(completeButton()).toHaveFocus();
    expect(titleBox()).toHaveValue('기획서 초안 2차');
    expect(onClose).not.toHaveBeenCalled();

    await user.click(completeButton());
    expect(await screen.findByText('완료를 취소했어요. 고친 내용은 아직 저장하지 않았어요.')).toBeInTheDocument();
    await user.click(completeButton());
    await screen.findByText('완료했어요. 고친 내용은 아직 저장하지 않았어요.');
    await user.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(bodies(api)).toEqual([{ completed: true }, { completed: false }, { completed: true }, { title: '기획서 초안 2차' }]);
  });

  it('고치던 중 완료한 뒤 작성 취소: 고친 내용만 버리고 완료를 되돌리는 요청은 없다', async () => {
    const { api, user, onClose } = openTodo(TODO);
    await user.type(titleBox(), '!');
    await user.click(completeButton());
    await screen.findByText(/^완료했어요/);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(bodies(api)).toEqual([{ completed: true }]);
  });

  it("'시간 지정'이 켜진 채 연 창은 저장 전 변경이 있으므로 남는다 (D-037)", async () => {
    const { user, onClose } = openTodo({ ...TODO, time: null }, undefined, true);
    await user.click(completeButton());
    expect(await screen.findByText('완료했어요. 고친 내용은 아직 저장하지 않았어요.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('요청 중에 고치기 시작해도 창을 닫지 않는다', async () => {
    const { reply, release } = held();
    const { user, onClose } = openTodo(TODO, { 'PATCH /todos/:id': () => reply });
    await user.click(completeButton());
    await user.type(titleBox(), '!');
    release(json(200, { ...TODO, completed: true }));
    expect(await screen.findByText(/^완료했어요/)).toBeInTheDocument();
    expect(titleBox()).toHaveValue('기획서 초안!');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('완료 요청 중에는 저장·삭제·완료를 더 보내지 않는다', async () => {
    const { reply, release } = held();
    const { api, user, onClose } = openTodo(TODO, { 'PATCH /todos/:id': () => reply, 'DELETE /todos/:id': () => json(204) });
    await user.click(completeButton());
    expect(completeButton()).toHaveAttribute('aria-disabled', 'true');
    expect(completeButton()).toHaveAccessibleName('완료로 표시');
    await user.click(completeButton());
    await user.click(saveButton());
    await user.type(titleBox(), '{Enter}');
    expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
    expect(api.calls('PATCH /todos/:id')).toHaveLength(1);
    release(json(200, { ...TODO, completed: true }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('저장 중에는 완료를 보내지 않는다', async () => {
    const { reply, release } = held();
    const { api, user, onSaved } = openTodo(TODO, { 'PATCH /todos/:id': () => reply });
    await user.type(titleBox(), '!');
    await user.click(saveButton());
    await user.click(completeButton());
    expect(bodies(api)).toEqual([{ title: '기획서 초안!' }]);
    release(json(200, TODO));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('실패하면 상태를 되돌리고 창과 입력을 둔 채 알린다', async () => {
    const { user, store, onClose } = openTodo(TODO, {
      'GET /todos': () => json(200, [TODO]),
      'PATCH /todos/:id': () => problem(500, 'INTERNAL_ERROR', '저장하지 못했어요.'),
    });
    await store.dispatch(fetchDayTodos({ date: '2026-09-24' }));
    await user.type(titleBox(), '!');
    await user.click(completeButton());
    await waitFor(() => expect(store.getState().notice.items).toHaveLength(1));
    expect(completeButton()).toHaveAccessibleName('완료로 표시');
    expect(completeButton()).toHaveAttribute('aria-disabled', 'false');
    expect(store.getState().todo.items[0].completed).toBe(false);
    expect(titleBox()).toHaveValue('기획서 초안!');
    expect(screen.queryByText(/아직 저장하지 않았어요/)).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('요청 중에 창을 닫았으면 나중에 온 성공이 닫기를 다시 부르지 않는다', async () => {
    const { reply, release } = held();
    const { user, store, onClose, unmount } = openTodo(TODO, { 'GET /todos': () => json(200, [TODO]), 'PATCH /todos/:id': () => reply });
    await store.dispatch(fetchDayTodos({ date: '2026-09-24' }));
    await user.click(completeButton());
    unmount();
    release(json(200, { ...TODO, completed: true, title: '응답' }));
    await waitFor(() => expect(store.getState().todo.items[0].title).toBe('응답'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('저장은 한 번만 보낸다 (D-169, #554)', () => {
  it('화면이 다시 그려지기 전에 두 번 눌러도 한 번만 나가고, 실패하면 다시 저장할 수 있다', async () => {
    const answers = [problem(500, 'INTERNAL_ERROR', '서버 오류'), json(201, { ...TODO, id: 50 })];
    const { api, user, onSaved } = openCreate({ 'POST /todos': () => answers.shift()! });
    await user.type(screen.getByRole('textbox', { name: '제목' }), '장보기');
    pressTwice(saveButton());
    await waitFor(() => expect(api.calls('POST /todos')).not.toHaveLength(0));
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(await screen.findByText('서버 오류')).toBeInTheDocument();
    await waitFor(() => expect(saveButton()).toBeEnabled());
    pressTwice(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('POST /todos')).toHaveLength(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('저장하는 도중에 다시 제출해도 더 보내지 않는다', async () => {
    let answer: () => void = () => undefined;
    const { api, user, onSaved } = openCreate({ 'POST /todos': () => new Promise((resolve) => (answer = () => resolve(json(201, { ...TODO, id: 50 })))) });
    await user.type(screen.getByRole('textbox', { name: '제목' }), '장보기');
    const button = saveButton();
    await user.click(button);
    submitAgain(button);
    expect(api.calls('POST /todos')).toHaveLength(1);
    answer();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('입력이 잘못돼 보내지 않은 뒤에도 고쳐서 저장할 수 있다', async () => {
    const { api, user, onSaved } = openCreate();
    pressTwice(saveButton());
    expect(api.calls('POST /todos')).toHaveLength(0);
    await user.type(screen.getByRole('textbox', { name: '제목' }), '장보기');
    pressTwice(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(api.calls('POST /todos')).toHaveLength(1);
  });
});
