import type { ComponentProps } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setTime, timeValue } from '@/test/time';
import { setResizeHeight, setViewportWidth } from '@/test/viewport';

import QuickAddSchedule from './QuickAddSchedule';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 24, 10, 0));
});
afterEach(() => vi.useRealTimers());

const ANCHOR = { left: 200, top: 300, right: 340, bottom: 346 };

const open = (props: Partial<ComponentProps<typeof QuickAddSchedule>> = {}) => {
  setViewportWidth(1440);
  const api = mockApi({ 'POST /schedules': (req) => json(201, { id: 50, ...(req.body as object) }) });
  const handlers = { onClose: vi.fn(), onSaved: vi.fn(), onTodoSaved: vi.fn(), onOpenDetail: vi.fn(), onOpenTodoDetail: vi.fn(), onPreviewChange: vi.fn() };
  const view = renderWithStore(
    <QuickAddSchedule variant="popover" date="2026-09-24" startTime="14:00" anchor={ANCHOR} categories={CATEGORIES} {...handlers} {...props} />
  );
  return { api, ...handlers, ...view };
};

const dialog = () => screen.getByRole('dialog', { name: '빠른 추가' });
const titleInput = () => screen.getByRole('textbox', { name: '제목' });

describe('빠른 추가 팝업 (US-10, D-017, PC-03)', () => {
  it('누른 칸 시각부터 1시간, 날짜는 누른 날', () => {
    open();
    expect(within(dialog()).getByRole('button', { name: '시작 날짜 9월 24일 (목)' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: '종료 날짜 9월 24일 (목)' })).toBeInTheDocument();
    expect(timeValue(screen, '시작 시간')).toBe('14:00');
    expect(timeValue(screen, '종료 시간')).toBe('15:00');
    expect(titleInput()).toHaveFocus();
  });

  it("처음에는 '일정'이 골라져 있고 'Todo'로 바꿀 수 있다 (D-167)", () => {
    open();
    const kinds = within(screen.getByRole('group', { name: '종류' }));
    expect(kinds.getByRole('button', { name: '일정' })).toHaveAttribute('aria-pressed', 'true');
    expect(kinds.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'false');
    expect(kinds.getByRole('button', { name: 'Todo' })).toBeEnabled();
  });

  it('카테고리 기본은 미지정, 고를 수 있다', async () => {
    const { user } = open();
    const select = screen.getByRole('combobox', { name: '카테고리' });
    expect(select).toHaveDisplayValue('미지정');
    await user.selectOptions(select, '업무');
    expect(select).toHaveDisplayValue('업무');
  });

  it('제목·시간을 바꾸면 임시 블록 미리보기도 바뀐다', async () => {
    const { user, onPreviewChange } = open();
    expect(onPreviewChange).toHaveBeenLastCalledWith({ title: '', startDate: '2026-09-24', startTime: '14:00', endDate: '2026-09-24', endTime: '15:00' });
    await user.type(titleInput(), '팀 미팅');
    expect(onPreviewChange).toHaveBeenLastCalledWith({ title: '팀 미팅', startDate: '2026-09-24', startTime: '14:00', endDate: '2026-09-24', endTime: '15:00' });
  });

  it('시작 시간을 바꾸면 종료도 같은 길이만큼 옮겨진다', async () => {
    open();
    // time 칸은 브라우저가 한 번에 값을 바꾼다 (글자 단위 입력이 아님)
    setTime(screen, '시작 시간', '16:30');
    expect(timeValue(screen, '종료 시간')).toBe('17:30');
  });

  it('저장 → 08-api-design 모양으로 POST 하고 onSaved', async () => {
    const { api, user, onSaved } = open();
    await user.type(titleInput(), '팀 미팅');
    await user.selectOptions(screen.getByRole('combobox', { name: '카테고리' }), '업무');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('POST /schedules')[0].body).toEqual({
      title: '팀 미팅',
      allDay: false,
      start: '2026-09-24T14:00:00',
      end: '2026-09-24T15:00:00',
      categoryId: 3,
      color: null,
      description: null,
      location: null,
      url: null,
    });
  });

  it('제목 칸에서 Enter로도 저장', async () => {
    const { api, user } = open();
    await user.type(titleInput(), '운동{Enter}');
    await waitFor(() => expect(api.calls('POST /schedules')).toHaveLength(1));
  });

  it('제목이 비면 요청 없이 안내', async () => {
    const { api, user } = open();
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('제목을 입력하세요')).toBeInTheDocument();
    expect(api.calls('POST /schedules')).toHaveLength(0);
  });

  it('23:00을 누르면 종료는 다음 날 00:00 (자정까지)', async () => {
    const { api, user, onSaved } = open({ startTime: '23:00' });
    expect(timeValue(screen, '종료 시간')).toBe('00:00');
    await user.type(titleInput(), '야간 작업{Enter}');
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls('POST /schedules')[0].body).toMatchObject({ start: '2026-09-24T23:00:00', end: '2026-09-25T00:00:00' });
  });

  it.each(['취소', '닫기'])('입력한 것이 없으면 %s → 바로 닫힘 (임시 블록도 사라짐)', async (name) => {
    const { user, onClose } = open();
    await user.click(screen.getByRole('button', { name }));
    expect(onClose).toHaveBeenCalled();
  });

  it('입력한 것이 없으면 Esc·바깥 누르기 → 바로 닫힘', async () => {
    const { user, onClose } = open();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('quick-add-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('입력 중 바깥을 누르면 "작성을 취소할까요?" (D-037)', async () => {
    const { user, onClose } = open();
    await user.type(titleInput(), '팀');
    await user.click(screen.getByTestId('quick-add-backdrop'));
    const confirm = screen.getByRole('alertdialog', { name: '작성을 취소할까요?' });
    await user.click(within(confirm).getByRole('button', { name: '계속 작성' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(titleInput()).toHaveValue('팀');

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('자세히 입력 → 쓴 값을 그대로 넘긴다', async () => {
    const { user, onOpenDetail } = open();
    await user.type(titleInput(), '팀 미팅');
    await user.selectOptions(screen.getByRole('combobox', { name: '카테고리' }), '공부');
    await user.click(screen.getByRole('button', { name: '자세히 입력' }));
    expect(onOpenDetail).toHaveBeenCalledWith(
      expect.objectContaining({ title: '팀 미팅', startDate: '2026-09-24', startTime: '14:00', endTime: '15:00', categoryId: 2 })
    );
  });

  it('PC 팝업은 누른 시간 옆에 (가리지 않게)', () => {
    setResizeHeight(300);
    open();
    expect(dialog()).toHaveStyle({ left: `${ANCHOR.right + 8}px`, top: `${ANCHOR.top}px` });
  });

  it('안내 문장(저장 실패·시간 오류)으로 팝업이 길어지면 다시 재서 저장 줄까지 화면 안에 둔다 (#444 820 검수)', () => {
    setResizeHeight(300);
    open();
    expect(dialog()).toHaveStyle({ top: `${ANCHOR.top}px` });
    act(() => setResizeHeight(600)); // 창 높이 768 - 600 = 168
    expect(dialog()).toHaveStyle({ top: '168px' });
  });

  it('화면보다 길어지면(낮은 화면에서 저장 실패 안내 + 날짜 선택) 화면 높이까지만 두고 안에서 스크롤한다 (#444 820×600 검수)', () => {
    setResizeHeight(300);
    open();
    expect(dialog()).toHaveStyle({ maxHeight: '768px' });
    act(() => setResizeHeight(900)); // 창 높이 768보다 길다
    expect(dialog()).toHaveStyle({ top: '0px', maxHeight: '768px', overflowY: 'auto' });
  });

  it('날짜 선택이 열린 채 [저장]을 누르면 떼는 순간까지 달력을 그대로 둬서(눌렀을 때 저장 버튼이 움직이지 않게) 한 번에 저장된다 (#444 PO 재검수 7618661633)', async () => {
    const { user, api } = open();
    await user.type(titleInput(), '달력 연 채 저장');
    await user.click(screen.getByRole('button', { name: /^종료 날짜/ }));
    const save = within(dialog()).getByRole('button', { name: '저장' });
    fireEvent.pointerDown(save);
    expect(screen.getByRole('dialog', { name: '종료 날짜 선택' })).toBeInTheDocument(); // 누른 순간에는 모양이 바뀌지 않는다
    fireEvent.pointerUp(save);
    expect(screen.queryByRole('dialog', { name: '종료 날짜 선택' })).not.toBeInTheDocument();
    fireEvent.click(save);
    await waitFor(() => expect(api.calls('POST /schedules')).toHaveLength(1));
  });

  it('날짜 선택이 열린 채 제목 칸을 누르면 달력은 닫히고 초점은 누른 제목 칸에 남는다 (날짜 버튼으로 빼앗지 않음)', async () => {
    const { user } = open();
    await user.click(screen.getByRole('button', { name: /^종료 날짜/ }));
    await user.click(titleInput());
    expect(screen.queryByRole('dialog', { name: '종료 날짜 선택' })).not.toBeInTheDocument();
    expect(titleInput()).toHaveFocus();
  });

  it('날짜 선택 바깥을 눌렀다가 다른 곳에서 떼도(끌기·취소) 달력은 닫힌다', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^종료 날짜/ }));
    fireEvent.pointerDown(titleInput());
    fireEvent.pointerCancel(document.body);
    expect(screen.queryByRole('dialog', { name: '종료 날짜 선택' })).not.toBeInTheDocument();
  });

  it('날짜 선택을 열면 팝업 안에서 달력이 보이게 스크롤한다 (#444 820×600 검수)', async () => {
    const original = Element.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView; // jsdom에는 없다
    try {
      const { user } = open();
      await user.click(screen.getByRole('button', { name: /^종료 날짜/ }));
      const picker = screen.getByRole('dialog', { name: '종료 날짜 선택' });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts).toContain(picker);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});

describe('모바일 빠른 추가 바텀 시트 (US-10, MO-12)', () => {
  it('아래 시트: 자세히 입력 + 저장 (취소 버튼 없음)', () => {
    open({ variant: 'sheet', anchor: undefined });
    expect(dialog()).toHaveAttribute('data-variant', 'sheet');
    expect(screen.getByRole('button', { name: '저장' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '자세히 입력' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument();
  });
});

describe('빠른 추가 시간 조절 (D-053)', () => {
  it('끌어서 만든 길이로 시작 (09:00부터 2시간), 아직 입력한 것은 없음', async () => {
    const { user, onClose } = open({ startTime: '09:00', durationMinutes: 120 });
    expect(timeValue(screen, '시작 시간')).toBe('09:00');
    expect(timeValue(screen, '종료 시간')).toBe('11:00');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled(); // 확인 없이 닫힘
  });

  it('임시 블록 손잡이로 바꾼 시간이 시간 칸에 들어온다', () => {
    const view = open();
    view.rerender(
      <QuickAddSchedule
        variant="popover"
        date="2026-09-24"
        startTime="14:00"
        anchor={ANCHOR}
        categories={CATEGORIES}
        onClose={view.onClose}
        onSaved={view.onSaved}
        onTodoSaved={view.onTodoSaved}
        onOpenDetail={view.onOpenDetail}
        onOpenTodoDetail={view.onOpenTodoDetail}
        onPreviewChange={view.onPreviewChange}
        times={{ startDate: '2026-09-24', startTime: '14:30', endDate: '2026-09-24', endTime: '16:00' }}
      />
    );
    expect(timeValue(screen, '시작 시간')).toBe('14:30');
    expect(timeValue(screen, '종료 시간')).toBe('16:00');
    expect(view.onPreviewChange).toHaveBeenLastCalledWith({ title: '', startDate: '2026-09-24', startTime: '14:30', endDate: '2026-09-24', endTime: '16:00' });
  });

  it('시간 칸에서는 분을 자유롭게 (14:10)', () => {
    open();
    setTime(screen, '시작 시간', '14:10');
    expect(timeValue(screen, '시작 시간')).toBe('14:10');
    expect(timeValue(screen, '종료 시간')).toBe('15:10');
  });

  it('입력했는지를 바깥(AppShell)에 알린다 — 다른 빈 시간을 누를 때 확인용 (Q7)', async () => {
    const onDirtyChange = vi.fn();
    const { user } = open({ onDirtyChange });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await user.type(titleInput(), '팀');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('바깥을 눌렀는데 그 아래가 시간표 빈 칸이면 그 칸을 누른 것으로 넘긴다 (Q7)', async () => {
    const column = document.createElement('div');
    column.setAttribute('data-quick-add-slot', '');
    const onColumnClick = vi.fn();
    column.addEventListener('click', (event) => onColumnClick((event as MouseEvent).clientY));
    document.body.appendChild(column);
    const elementFromPoint = vi.fn((): Element => column);
    Object.defineProperty(document, 'elementFromPoint', { value: elementFromPoint, configurable: true });

    const { onClose } = open();
    fireEvent.click(screen.getByTestId('quick-add-backdrop'), { clientX: 120, clientY: 400 });
    expect(onColumnClick).toHaveBeenCalledWith(400);
    expect(onClose).not.toHaveBeenCalled();

    elementFromPoint.mockReturnValue(document.body);
    fireEvent.click(screen.getByTestId('quick-add-backdrop'), { clientX: 5, clientY: 5 });
    expect(onClose).toHaveBeenCalled();
    column.remove();
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('바깥을 눌렀는데 그 아래가 블록의 띠·여백이면 빈 칸이 아니라 닫기 요청, 체크칸은 그대로 완료로 넘긴다 (#527)', () => {
    const column = document.createElement('div');
    column.setAttribute('data-quick-add-slot', '');
    column.innerHTML = '<div data-block><div data-todo-block><input type="checkbox" /></div></div>';
    const onColumnClick = vi.fn();
    column.addEventListener('click', onColumnClick);
    document.body.appendChild(column);
    const checkbox = column.querySelector('input')!;
    const elementFromPoint = vi.fn((): Element => checkbox);
    Object.defineProperty(document, 'elementFromPoint', { value: elementFromPoint, configurable: true });

    const { onClose } = open();
    fireEvent.click(screen.getByTestId('quick-add-backdrop'), { clientX: 120, clientY: 400 });
    expect(checkbox.checked).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    onColumnClick.mockClear();
    elementFromPoint.mockReturnValue(column.querySelector('[data-todo-block]')!);
    fireEvent.click(screen.getByTestId('quick-add-backdrop'), { clientX: 110, clientY: 400 });
    expect(onColumnClick).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    column.remove();
    Reflect.deleteProperty(document, 'elementFromPoint');
  });
});

describe('빠른 추가 시작·종료 날짜 (D-112·123, #369 · 6b94e9a v1.4)', () => {
  const endDate = () => within(dialog()).getByRole('button', { name: /^종료 날짜/ });
  const saveButton = () => within(dialog()).getByRole('button', { name: '저장' });

  it("두 줄: 시작 [날짜][시각] · 종료 [날짜][시각]. 23:00 시작에서 종료를 00:30으로 → 종료 날짜 '다음 날', 다시 23:30이면 같은 날", () => {
    open({ startTime: '23:00', durationMinutes: 59 });
    setTime(screen, '종료 시간', '00:30');
    expect(endDate()).toHaveAccessibleName('종료 날짜 9월 25일 (금), 다음 날');
    expect(within(endDate()).getByText('다음 날')).toBeInTheDocument();
    setTime(screen, '종료 시간', '23:30');
    expect(endDate()).toHaveAccessibleName('종료 날짜 9월 24일 (목)');
  });

  it('종료 날짜 ▾ → 날짜 선택(달력), 화살표로 하루 뒤 → Enter → 고르고 버튼으로 초점. 그 뒤 종료 시각을 바꿔도 직접 고른 날짜는 그대로', async () => {
    const { user } = open({ startTime: '23:00', durationMinutes: 59 });
    await user.click(endDate());
    const picker = within(dialog()).getByRole('dialog', { name: '종료 날짜 선택' });
    expect(within(picker).getByRole('button', { name: '9월 24일 (목)' })).toHaveFocus();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(within(dialog()).queryByRole('dialog', { name: '종료 날짜 선택' })).not.toBeInTheDocument();
    expect(endDate()).toHaveFocus();
    expect(endDate()).toHaveAccessibleName('종료 날짜 9월 25일 (금), 다음 날');
    setTime(screen, '종료 시간', '23:30');
    expect(endDate()).toHaveAccessibleName('종료 날짜 9월 25일 (금), 다음 날');
  });

  it('날짜 선택: PageDown은 다음 달, Esc는 선택만 닫고 버튼으로 초점(빠른 추가는 그대로)', async () => {
    const { user, onClose } = open();
    await user.click(within(dialog()).getByRole('button', { name: /^시작 날짜/ }));
    await user.keyboard('{PageDown}');
    expect(within(dialog()).getByRole('button', { name: '10월 24일 (토)' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(within(dialog()).queryByRole('dialog', { name: '시작 날짜 선택' })).not.toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: /^시작 날짜/ })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('시작 날짜를 바꾸면 길이를 유지하며 종료도 따라간다', async () => {
    const { user } = open();
    await user.click(within(dialog()).getByRole('button', { name: /^시작 날짜/ }));
    await user.keyboard('{ArrowDown}{Enter}'); // 일주일 뒤
    expect(within(dialog()).getByRole('button', { name: /^시작 날짜/ })).toHaveAccessibleName('시작 날짜 10월 1일 (목)');
    expect(endDate()).toHaveAccessibleName('종료 날짜 10월 1일 (목)');
    expect(timeValue(screen, '종료 시간')).toBe('15:00');
  });

  it('종료가 시작보다 빠르면 문장 오류 + 저장 막힘, 같으면 \'종료가 시작과 같아요\'', () => {
    open();
    setTime(screen, '종료 시간', '14:00');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('종료가 시작과 같아요. 종료 시간을 바꿔 주세요.');
    expect(saveButton()).toBeDisabled();
    expect(endDate()).toHaveAccessibleDescription('종료가 시작과 같아요. 종료 시간을 바꿔 주세요.');
    for (const box of within(screen.getByRole('group', { name: '종료 시간' })).getAllByRole('combobox')) expect(box).toHaveAttribute('aria-invalid', 'true');
  });

  it('직접 고른 종료 날짜가 시작보다 이르면 오류 (날짜를 덮어쓰지 않음)', async () => {
    const { user } = open();
    await user.click(endDate());
    await user.keyboard('{ArrowLeft}{Enter}');
    expect(endDate()).toHaveAccessibleName('종료 날짜 9월 23일 (수)');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('종료가 시작보다 빨라요. 종료 날짜나 시간을 확인해 주세요.');
    expect(saveButton()).toBeDisabled();
  });

  it('저장하면 고른 날짜로 POST', async () => {
    const { user, api } = open({ startTime: '23:00', durationMinutes: 59 });
    await user.type(titleInput(), '야간 배포');
    setTime(screen, '종료 시간', '00:30');
    await user.click(saveButton());
    await waitFor(() => expect(api.calls('POST /schedules')).toHaveLength(1));
    expect(api.calls('POST /schedules')[0].body).toMatchObject({ start: '2026-09-24T23:00:00', end: '2026-09-25T00:30:00' });
  });

  it('자세히 입력에도 같은 시작·종료 날짜를 넘긴다', async () => {
    const { user, onOpenDetail } = open({ startTime: '23:00', durationMinutes: 59 });
    setTime(screen, '종료 시간', '00:30');
    await user.click(within(dialog()).getByRole('button', { name: '자세히 입력' }));
    expect(onOpenDetail).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-09-24', startTime: '23:00', endDate: '2026-09-25', endTime: '00:30' }));
  });

  it('보는 해와 다른 날짜는 연도를 붙인다 (12월 31일 23:10 → 2027년 1월 1일)', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 10));
    open({ date: '2026-12-31', startTime: '23:10', durationMinutes: 60 });
    expect(endDate()).toHaveAccessibleName('종료 날짜 2027년 1월 1일 (금), 다음 날');
  });
});
