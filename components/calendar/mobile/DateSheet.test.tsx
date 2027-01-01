import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES, loadedDay } from '@/test/fixtures';
import { renderWithStore } from '@/test/render';
import { SEED_SCHEDULES } from '@/test/seed';
import { applySettings } from '@store/slices/settingsSlice';

import DateSheet from './DateSheet';

const setup = () => {
  const onClose = vi.fn();
  const onOpenDayPlan = vi.fn();
  renderWithStore(
    <DateSheet
      date="2026-09-25"
      day={loadedDay(SEED_SCHEDULES)}
      categoriesById={new Map(CATEGORIES.map((c) => [c.id, c]))}
      onOpenSchedule={vi.fn()}
      onOpenDayPlan={onOpenDayPlan}
      onClose={onClose}
    />
  );
  const handle = screen.getByRole('button', { name: '시트 닫기' });
  const sheet = screen.getByRole('region', { name: '9월 25일 (금) 날짜 시트' });
  return { onClose, onOpenDayPlan, handle, sheet };
};

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

describe('모바일 날짜 시트 (MO-01 ③, US-06)', () => {
  it('그날 일정과 하루 계획 보기', async () => {
    const { onOpenDayPlan } = setup();
    expect(screen.getByText('치과')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '하루 계획 보기' }));
    expect(onOpenDayPlan).toHaveBeenCalledWith('2026-09-25');
  });

  it('여러 날 종일 일정은 걸친 날의 목록 맨 위에 "종일"로', () => {
    const trip = { ...SEED_SCHEDULES[0], id: 40, title: '출장', allDay: true, start: '2026-09-24T00:00:00', end: '2026-09-26T23:59:59', url: null };
    renderWithStore(
      <DateSheet
        date="2026-09-25"
        day={loadedDay([...SEED_SCHEDULES, trip])}
        categoriesById={new Map(CATEGORIES.map((c) => [c.id, c]))}
        onOpenSchedule={vi.fn()}
        onOpenDayPlan={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const items = within(screen.getByRole('list', { name: '일정 목록' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('종일출장');
  });

  it('손잡이를 누르면 닫힌다', () => {
    const { handle, onClose } = setup();
    fireEvent.click(handle);
    expect(onClose).toHaveBeenCalled();
  });

  it('끌기 시작하면 포인터를 붙잡아 손잡이 밖에서 떼도 받는다 (US-06 검수)', () => {
    const { handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 7, clientY: 500 });
    expect(handle.setPointerCapture).toHaveBeenCalledWith(7);
  });

  it('끄는 동안 시트가 손가락을 따라 내려오고, 60px 넘게 끌고 떼면 닫힌다', () => {
    const { handle, sheet, onClose } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 540 });
    expect(sheet.style.transform).toBe('translateY(40px)');
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 480 }); // 위로는 안 따라감
    expect(sheet.style.transform).toBe('translateY(0px)');
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 580 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 580 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('조금만 끌고 떼면 제자리로 돌아가고, 뒤따르는 클릭으로 닫히지 않는다', () => {
    const { handle, sheet, onClose } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 530 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 530 });
    fireEvent.click(handle);
    expect(sheet.style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('끌기가 취소되면(pointercancel) 제자리로', () => {
    const { handle, sheet, onClose } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 600 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(sheet.style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('빈 날짜 시트 + 추가 안내 (US-30, MO-17, #427 ①)', () => {
  const renderSheet = (schedules = SEED_SCHEDULES, date = '2026-09-23') => {
    const onAdd = vi.fn();
    renderWithStore(
      <DateSheet
        date={date}
        day={loadedDay(schedules)}
        categoriesById={new Map(CATEGORIES.map((c) => [c.id, c]))}
        onOpenSchedule={vi.fn()}
        onOpenDayPlan={vi.fn()}
        onClose={vi.fn()}
        onAddSchedule={onAdd}
      />
    );
    return { onAdd };
  };

  it("일정이 없는 날: '이날 일정이 없어요' + [일정 추가] → 그 날짜로 일정 추가", () => {
    const { onAdd } = renderSheet();
    const sheet = screen.getByRole('region', { name: '9월 23일 (수) 날짜 시트' });
    expect(within(sheet).getByText('이날 일정이 없어요')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: '9월 23일 (수) 일정 추가' }));
    expect(onAdd).toHaveBeenCalledWith('2026-09-23');
  });

  it('일정이 있는 날에는 빈 안내와 [일정 추가]가 없다', () => {
    renderSheet(SEED_SCHEDULES, '2026-09-25');
    expect(screen.queryByText('이날 일정이 없어요')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /일정 추가/ })).not.toBeInTheDocument();
  });
});


describe('날짜 시트·폴드 패널의 12시간 시각은 한 줄 (#443 후속)', () => {
  it("12시간: '오후 12:30'처럼 긴 시각도 줄바꿈 없는 칸, 24시간: 원래 폭 그대로", () => {
    const lunch = { ...SEED_SCHEDULES[0], id: 41, title: '점심', allDay: false, start: '2026-09-25T12:30:00', end: '2026-09-25T13:30:00', url: null };
    const { store } = renderWithStore(
      <DateSheet date="2026-09-25" day={loadedDay([lunch])} categoriesById={new Map()} onOpenSchedule={vi.fn()} onOpenDayPlan={vi.fn()} onClose={vi.fn()} />
    );
    expect(screen.getByText('12:30')).toHaveClass('w-10');
    expect(screen.getByText('12:30')).not.toHaveClass('max-tablet:whitespace-nowrap');
    act(() => void store.dispatch(applySettings({ timeFormat: '12H' })));
    expect(screen.getByText('오후 12:30')).toHaveClass('max-tablet:whitespace-nowrap', 'max-tablet:w-auto');
  });
});

describe('작은 날짜 시트에서 + 버튼이 제목을 덮지 않는다 (#443 PO 8222278858)', () => {
  const list = (sheet: HTMLElement) => sheet.lastElementChild as HTMLElement;

  it('작게 볼 때는 + 버튼 자리만큼 오른쪽을 비우고, 크게 보면 원래 폭을 다 쓴다', () => {
    const { sheet } = setup();
    expect(list(sheet)).toHaveClass('pr-[60px]');
    fireEvent.click(screen.getByRole('button', { name: '크게 보기' }));
    expect(list(sheet)).not.toHaveClass('pr-[60px]');
    fireEvent.click(screen.getByRole('button', { name: '작게 보기' }));
    expect(list(sheet)).toHaveClass('pr-[60px]');
  });

  it('제목은 24시간·12시간 모두 다섯 글자 자리를 지키고, 모자라면 시각 아랫줄로 내려간다', () => {
    const { store } = renderWithStore(
      <DateSheet date="2026-09-25" day={loadedDay(SEED_SCHEDULES)} categoriesById={new Map()} onOpenSchedule={vi.fn()} onOpenDayPlan={vi.fn()} onClose={vi.fn()} />
    );
    const title = () => screen.getByText('치과');
    expect(title()).toHaveClass('max-tablet:basis-[5em]');
    expect(title().parentElement).toHaveClass('max-tablet:flex-wrap');
    act(() => void store.dispatch(applySettings({ timeFormat: '12H' })));
    expect(title()).toHaveClass('max-tablet:basis-[7em]');
    expect(title().parentElement).toHaveClass('max-tablet:flex-wrap');
  });
});

describe('좁은 날짜 시트에서 링크가 있는 일정도 제목이 다섯 글자 자리를 지킨다 (#443 PO 8222626401)', () => {
  const linked = { ...SEED_SCHEDULES[0], id: 51, title: '링크 회의', allDay: false, start: '2026-09-25T10:00:00', end: '2026-09-25T11:00:00', url: 'https://example.com/a' };
  const plain = { ...linked, id: 52, title: '그냥 회의', url: null };
  const renderSheet = () =>
    renderWithStore(
      <DateSheet date="2026-09-25" day={loadedDay([linked, plain])} categoriesById={new Map()} onOpenSchedule={vi.fn()} onOpenDayPlan={vi.fn()} onClose={vi.fn()} />
    );

  it('자리가 모자라면 링크는 시각 줄 오른쪽으로 올라가고 제목이 아랫줄 전체를 쓴다 (12시간은 시각이 길어 더 일찍)', () => {
    const { store } = renderSheet();
    const link = () => screen.getByRole('link', { name: '링크 회의 링크 열기' });
    const title = () => screen.getByText('링크 회의');
    expect(link().closest('li')).toHaveClass('[container-type:inline-size]');
    expect(link()).toHaveClass('[@container(max-width:170px)]:absolute', '[@container(max-width:170px)]:top-0');
    expect(title()).toHaveClass('[@container(max-width:170px)]:basis-full');
    act(() => void store.dispatch(applySettings({ timeFormat: '12H' })));
    expect(link()).toHaveClass('[@container(max-width:224px)]:absolute');
    expect(title()).toHaveClass('[@container(max-width:224px)]:basis-full');
  });

  it('링크와 제목은 따로 누른다: 링크는 일정 버튼 밖에 있다', () => {
    renderSheet();
    const button = screen.getByText('링크 회의').closest('button') as HTMLElement;
    expect(within(button).queryByRole('link')).not.toBeInTheDocument();
  });

  it('링크가 없는 일정은 그대로', () => {
    renderSheet();
    expect(screen.getByText('그냥 회의').className).not.toContain('@container');
  });
});
