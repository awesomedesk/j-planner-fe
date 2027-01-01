import type { ComponentProps } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setTime, timeValue } from '@/test/time';
import { setViewportWidth } from '@/test/viewport';
import { saveSettings } from '@store/slices/settingsSlice';
import { hasUnsaved } from '@utils/unsavedWarning';

import QuickAddSchedule from './QuickAddSchedule';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 14, 10, 0));
  setViewportWidth(1440);
});
afterEach(() => vi.useRealTimers());

const open = (props: Partial<ComponentProps<typeof QuickAddSchedule>> = {}, respond: () => MockResponse | Promise<MockResponse> = () => json(201, { id: 50 })) => {
  const api = mockApi({ 'POST /schedules': respond, 'POST /todos': respond, 'PATCH /settings': (req) => json(200, req.body) });
  const handlers = { onClose: vi.fn(), onSaved: vi.fn(), onTodoSaved: vi.fn(), onOpenDetail: vi.fn(), onOpenTodoDetail: vi.fn(), onPreviewChange: vi.fn(), onDirtyChange: vi.fn() };
  const view = renderWithStore(
    <QuickAddSchedule variant="popover" date="2026-11-14" startTime="14:00" anchor={{ left: 200, top: 300, right: 340, bottom: 346 }} categories={CATEGORIES} {...handlers} {...props} />
  );
  const choose = (name: '일정' | 'Todo') => view.user.click(screen.getByRole('button', { name }));
  return { api, choose, ...handlers, ...view };
};
/** 23:30 ~ 다음 날 00:30 */
const LATE = { startTime: '23:30' };
const title = () => screen.getByRole('textbox', { name: '제목' });
const withTime = () => screen.getByRole('switch', { name: '시간 지정' });
const save = () => screen.getByRole('button', { name: '저장' });
const SHORTENED = 'Todo는 그날 안에 끝나요. 종료를 11월 14일 (토) 24:00으로 줄였어요. (일정 종료: 11월 15일 (일) 00:30)';

describe('빠른 추가의 Todo 탭 (US-10, D-167 · v1.14, #549)', () => {
  it('제목·카테고리·날짜·시작 시각을 지킨 채 바뀌고, 누른 탭에 초점이 남는다. 바꾼 것만으로는 작성한 내용이 아니다', async () => {
    const { user, choose, onDirtyChange, onClose } = open();
    await choose('Todo');
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '날짜 11월 14일 (토)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /종료 날짜/ })).not.toBeInTheDocument();
    expect(withTime()).toBeChecked();
    expect([timeValue(screen, '시작 시간'), timeValue(screen, '종료 시간')]).toEqual(['14:00', '15:00']);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await user.type(title(), '장보기');
    await user.selectOptions(screen.getByRole('combobox', { name: '카테고리' }), '업무');
    await choose('일정');
    expect(title()).toHaveValue('장보기');
    expect(screen.getByRole('combobox', { name: '카테고리' })).toHaveDisplayValue('업무');
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('하루 Todo 한 건으로 저장한다 (시간 포함)', async () => {
    const { api, user, choose, onTodoSaved, onSaved } = open();
    await choose('Todo');
    await user.type(title(), '장보기{Enter}');
    await waitFor(() => expect(onTodoSaved).toHaveBeenCalledTimes(1));
    expect(api.calls('POST /todos').map((call) => call.body)).toEqual([
      { title: '장보기', type: 'DAY', startDate: '2026-11-14', endDate: '2026-11-14', time: { start: '14:00', durationMinutes: 60 }, color: null },
    ]);
    expect(onSaved).not.toHaveBeenCalled();
    expect(api.calls('POST /schedules')).toHaveLength(0);
  });

  it('시간을 끄면 시각 칸이 사라지고 목록에만 담긴다고 알린다. 끈 것은 바꾼 내용이다', async () => {
    const { api, user, choose, onPreviewChange, onDirtyChange, onTodoSaved } = open();
    await choose('Todo');
    await user.click(withTime());
    expect(screen.queryByRole('group', { name: '시작 시간' })).not.toBeInTheDocument();
    expect(screen.getByText('시간표에는 보이지 않고 그날 Todo 목록에 담겨요.')).toBeInTheDocument();
    expect(onPreviewChange).toHaveBeenLastCalledWith(expect.objectContaining({ mark: 'none' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(hasUnsaved()).toBe(true);
    await user.type(title(), '장보기{Enter}');
    await waitFor(() => expect(onTodoSaved).toHaveBeenCalled());
    expect(api.calls('POST /todos')[0].body).toMatchObject({ time: null });
  });

  it('월간에서 열면 시간 없이 시작하고, 켜면 월간 기본 시각이다. 표식은 날짜만', async () => {
    const { user, choose, onPreviewChange, onDirtyChange } = open({ isFromMonth: true, startTime: '23:00', durationMinutes: 59 });
    await choose('Todo');
    expect(withTime()).not.toBeChecked();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByText('월간 달력에는 보이지 않고 그날 Todo 목록에 담겨요.')).toBeInTheDocument();
    expect(onPreviewChange).toHaveBeenLastCalledWith(expect.objectContaining({ mark: 'date', startDate: '2026-11-14' }));
    await user.click(withTime());
    expect([timeValue(screen, '시작 시간'), timeValue(screen, '종료 시간')]).toEqual(['23:00', '23:59']);
    expect(onPreviewChange).toHaveBeenLastCalledWith(expect.objectContaining({ mark: 'date' }));
    await choose('일정');
    expect(onPreviewChange.mock.lastCall?.[0]).not.toHaveProperty('mark');
  });

  describe('자정을 넘기지 않는다', () => {
    it('다음 날로 끝나는 일정은 그날 24:00으로 줄이고 원래 종료까지 알린다. 돌아가면 원래 종료', async () => {
      const { api, user, choose, onPreviewChange } = open(LATE);
      await choose('Todo');
      expect(timeValue(screen, '종료 시간')).toBe('00:00');
      expect(screen.getByText(SHORTENED)).toHaveAttribute('role', 'status');
      expect(onPreviewChange).toHaveBeenLastCalledWith({ title: '', startDate: '2026-11-14', startTime: '23:30', endDate: '2026-11-15', endTime: '00:00' });
      await choose('일정');
      expect(screen.queryByText(SHORTENED)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '종료 날짜 11월 15일 (일), 다음 날' })).toBeInTheDocument();
      expect(timeValue(screen, '종료 시간')).toBe('00:30');
      await choose('Todo');
      await user.type(title(), '정리{Enter}');
      await waitFor(() => expect(api.calls('POST /todos')[0]?.body).toMatchObject({ time: { start: '23:30', durationMinutes: 30 } }));
    });

    it('시작만 고치고 돌아가면 원래 길이, 종료를 고치면 고친 종료', async () => {
      const { choose } = open(LATE);
      await choose('Todo');
      setTime(screen, '시작 시간', '22:00');
      expect(timeValue(screen, '종료 시간')).toBe('23:00');
      await choose('일정');
      expect([timeValue(screen, '시작 시간'), timeValue(screen, '종료 시간')]).toEqual(['22:00', '23:00']);
      await choose('Todo');
      setTime(screen, '종료 시간', '00:00');
      expect(screen.getByText('종료 00:00은 이날 24:00이에요.')).toBeInTheDocument();
      await choose('일정');
      expect(screen.getByRole('button', { name: '종료 날짜 11월 15일 (일), 다음 날' })).toBeInTheDocument();
    });

    it('12시간 표시에서는 안내의 시각도 12시간', async () => {
      const { choose, store } = open(LATE);
      await act(async () => void (await store.dispatch(saveSettings({ timeFormat: '12H' }))));
      await choose('Todo');
      expect(screen.getByText(SHORTENED.replace('00:30', '오전 12:30'))).toBeInTheDocument();
      setTime(screen, '종료 시간', '23:45');
      setTime(screen, '종료 시간', '00:00');
      expect(screen.getByText('종료 오전 12:00은 이날 24:00이에요.')).toBeInTheDocument();
    });
  });

  it('날짜를 바꾸면 시각은 그대로, 그 날짜로 저장한다', async () => {
    const { api, user, choose } = open();
    await choose('Todo');
    await user.click(screen.getByRole('button', { name: '날짜 11월 14일 (토)' }));
    await user.click(within(screen.getByRole('dialog', { name: '날짜 선택' })).getByRole('button', { name: /11월 20일/ }));
    expect(screen.getByRole('button', { name: '날짜 11월 20일 (금)' })).toHaveFocus();
    await user.type(title(), '장보기{Enter}');
    await waitFor(() => expect(api.calls('POST /todos')[0]?.body).toMatchObject({ startDate: '2026-11-20', endDate: '2026-11-20', time: { start: '14:00', durationMinutes: 60 } }));
  });

  describe('오류와 저장', () => {
    it('제목이 비면 요청 없이 제목 칸으로 초점', async () => {
      const { api, user, choose } = open();
      await choose('Todo');
      await user.click(save());
      expect(screen.getByText('제목을 입력하세요')).toBeInTheDocument();
      expect(title()).toHaveFocus();
      expect(title()).toHaveAttribute('aria-invalid', 'true');
      await user.type(title(), '가');
      expect(screen.queryByText('제목을 입력하세요')).not.toBeInTheDocument();
      expect(api.calls('POST /todos')).toHaveLength(0);
    });

    it('종료가 시작보다 이르면 바로 알리고 [저장]·Enter를 막는다. 시간을 끄면 저장할 수 있다', async () => {
      const { api, user, choose } = open();
      await choose('Todo');
      setTime(screen, '종료 시간', '13:00');
      expect(screen.getByRole('alert')).toHaveTextContent('종료가 시작보다 빨라요.');
      expect(save()).toBeDisabled();
      await user.type(title(), '장보기{Enter}');
      expect(api.calls('POST /todos')).toHaveLength(0);
      await user.click(withTime());
      expect(save()).toBeEnabled();
    });

    it('보내는 동안 다시 눌러도, 탭을 바꾸려 해도 요청은 한 번', async () => {
      let answer: (response: MockResponse) => void = () => undefined;
      const { api, user, choose, onTodoSaved } = open({}, () => new Promise((resolve) => (answer = resolve)));
      await choose('Todo');
      await user.type(title(), '장보기');
      await user.dblClick(save());
      await choose('일정');
      await user.type(title(), '{Enter}');
      expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true');
      await act(async () => answer(json(201, { id: 50 })));
      await waitFor(() => expect(onTodoSaved).toHaveBeenCalledTimes(1));
      expect(api.calls('POST /todos')).toHaveLength(1);
      expect(api.calls('POST /schedules')).toHaveLength(0);
    });

    it('서버가 알린 오류는 그 칸에, 그 밖의 실패는 아래에 보이고 입력은 남는다', async () => {
      const answers = [problem(400, 'VALIDATION_FAILED', '입력을 확인하세요', [{ field: 'categoryId', message: '없는 카테고리예요' }]), problem(500, 'INTERNAL_ERROR', '서버 오류')];
      const { user, choose, onTodoSaved } = open({}, () => answers.shift() as MockResponse);
      await choose('Todo');
      await user.type(title(), '장보기{Enter}');
      expect(await screen.findByText('없는 카테고리예요')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: '카테고리' })).toHaveFocus();
      await user.click(save());
      expect(await screen.findByText('서버 오류')).toHaveAttribute('role', 'alert');
      expect(title()).toHaveValue('장보기');
      expect(onTodoSaved).not.toHaveBeenCalled();
    });
  });

  describe('저장 버튼을 화면이 다시 그려지기 전에 두 번 눌러도', () => {
    const pressTwice = () =>
      act(() => {
        save().click();
        save().click();
      });

    it.each([
      ['Todo', 'POST /todos'],
      ['일정', 'POST /schedules'],
    ] as const)('%s 저장 요청은 한 번만 나가고, 실패하면 다시 저장할 수 있다', async (kind, key) => {
      const answers = [problem(500, 'INTERNAL_ERROR', '서버 오류'), json(201, { id: 50 })];
      const { api, user, choose, onSaved, onTodoSaved } = open({}, () => answers.shift() ?? json(201, { id: 51 }));
      await choose(kind);
      await user.type(title(), '장보기');
      pressTwice();
      expect(await screen.findByText('서버 오류')).toBeInTheDocument();
      expect(api.calls(key)).toHaveLength(1);
      await waitFor(() => expect(save()).toBeEnabled());
      pressTwice();
      const saved = kind === 'Todo' ? onTodoSaved : onSaved;
      await waitFor(() => expect(saved).toHaveBeenCalled());
      expect(api.calls(key)).toHaveLength(2);
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('입력이 잘못돼 보내지 않았을 때도 고쳐서 바로 저장할 수 있다', async () => {
      const { api, user, choose, onTodoSaved } = open();
      await choose('Todo');
      pressTwice();
      expect(api.calls('POST /todos')).toHaveLength(0);
      await user.type(title(), '장보기');
      pressTwice();
      await waitFor(() => expect(onTodoSaved).toHaveBeenCalledTimes(1));
      expect(api.calls('POST /todos')).toHaveLength(1);
    });
  });

  it("'자세히 입력'은 쓴 값을 Todo 창으로 넘긴다", async () => {
    const { user, choose, onOpenTodoDetail, onOpenDetail } = open(LATE);
    await choose('Todo');
    await user.type(title(), '장보기');
    await user.click(screen.getByRole('button', { name: '자세히 입력' }));
    const values = { type: 'DAY', startDate: '2026-11-14', endDate: '2026-11-14', hasTime: true, startTime: '23:30', endTime: '00:00', categoryId: null, color: null };
    expect(onOpenTodoDetail).toHaveBeenCalledWith({ initial: { title: '', ...values }, draft: { title: '장보기', ...values } });
    expect(onOpenDetail).not.toHaveBeenCalled();
  });
});
