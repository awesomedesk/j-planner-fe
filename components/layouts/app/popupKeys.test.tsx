import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { CalendarViewMode } from '@/types/calendar';

import MobileAddMenu from './MobileAddMenu';
import MobileHeader from './MobileHeader';
import PcAddMenu from './PcAddMenu';

const onChange = vi.fn();
function Header() {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('MONTH');
  const change = (next: CalendarViewMode) => {
    onChange(next);
    setViewMode(next);
  };
  return <MobileHeader title="2026년 9월" viewMode={viewMode} onChangeViewMode={change} onToday={vi.fn()} categoryFilter={null} />;
}

describe("모바일 '화면 선택'의 키보드 사용 (US-29·44, #523)", () => {
  const trigger = () => screen.getByRole('button', { name: /^화면 선택: / });
  const option = (name: string) => screen.getByRole('option', { name });
  const setup = () => {
    onChange.mockClear();
    render(<Header />);
    act(() => trigger().focus());
    return userEvent.setup();
  };

  it.each([['Enter', '{Enter}'], ['Space', ' ']])('%s로 열면 지금 보기로 초점이 가고, 같은 키로 고르면 닫힌 뒤 버튼으로 돌아온다', async (_name, key) => {
    const user = setup();
    await user.keyboard(key);
    expect(option('월간')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(option('주간')).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled(); // 옮기는 것만으로는 바뀌지 않는다
    await user.keyboard(key);
    expect(onChange.mock.calls).toEqual([['WEEK']]);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('↑·↓는 양 끝에서 멈추고 Home·End로 처음과 끝', async () => {
    const user = setup();
    await user.keyboard('{Enter}{ArrowUp}');
    expect(option('월간')).toHaveFocus();
    await user.keyboard('{End}');
    expect(option('목록')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(option('목록')).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(option('일간')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(option('월간')).toHaveFocus();
  });

  it('다섯 보기를 키보드만으로 모두 고른다', async () => {
    const user = setup();
    for (let i = 0; i < 4; i += 1) await user.keyboard('{Enter}{ArrowDown}{Enter}');
    await user.keyboard('{Enter}{Home}{Enter}');
    expect(onChange.mock.calls.flat()).toEqual(['WEEK', 'THREE_DAY', 'DAY', 'LIST', 'MONTH']);
  });

  it('Esc는 바꾸지 않고 닫고 버튼으로, 이 목록만 닫는다', async () => {
    const user = setup();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    await user.keyboard('{Enter}{ArrowDown}');
    outer.mockClear();
    await user.keyboard('{Escape}');
    document.removeEventListener('keydown', outer);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger()).toHaveFocus();
    expect(outer).not.toHaveBeenCalled();
  });

  it('Tab으로 나가면 닫히고 다음 버튼으로, Shift+Tab은 닫히고 여는 버튼으로', async () => {
    const user = setup();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '오늘' })).toHaveFocus();
    act(() => trigger().focus());
    await user.keyboard('{Enter}');
    await user.tab({ shift: true });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('마우스는 지금대로: 눌러 열고, 다시 누르면 닫히고, 바깥을 눌러도 닫힌다', async () => {
    const user = setup();
    await user.click(trigger());
    await user.click(trigger());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.click(trigger());
    await user.click(screen.getByRole('heading'));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.click(trigger());
    await user.click(option('3일'));
    expect(onChange.mock.calls).toEqual([['THREE_DAY']]);
  });

  it('버튼 이름에 지금 보기가 들어 있다 (WCAG 2.5.3)', async () => {
    const user = setup();
    expect(trigger()).toHaveAccessibleName('화면 선택: 월간');
    await user.keyboard('{Enter}{End}{Enter}');
    expect(trigger()).toHaveAccessibleName('화면 선택: 목록');
  });
});

describe.each([
  ['PC', PcAddMenu, '일정', 'D-Day'],
  ['모바일', MobileAddMenu, '일정 추가', 'D-Day 추가'],
])("%s '추가' 메뉴의 키보드 사용 (US-44, #523)", (_name, Menu, first, last) => {
  const trigger = () => screen.getByRole('button', { name: /^추가/ });
  const item = (name: string) => screen.getByRole('menuitem', { name });
  const setup = () => {
    const onSelect = vi.fn();
    render(<div><Menu onSelect={onSelect} /><button type="button">뒤</button></div>);
    act(() => trigger().focus());
    return { onSelect, user: userEvent.setup() };
  };

  it('열면 첫 항목, ↑·↓는 끝에서 돌고 Home·End로 옮긴다', async () => {
    const { user } = setup();
    await user.keyboard('{Enter}');
    expect(item(first)).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(item(last)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item(first)).toHaveFocus();
    await user.keyboard('{End}');
    expect(item(last)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(item(first)).toHaveFocus();
  });

  it.each(['{Enter}', ' '])('항목에서 %s는 한 번만 고르고 닫는다', async (key) => {
    const { user, onSelect } = setup();
    await user.keyboard('{Enter}{ArrowDown}');
    await user.keyboard(key);
    expect(onSelect.mock.calls).toEqual([['TODO']]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Esc로 닫으면 초점이 버튼으로, Tab이면 메뉴를 닫고 나간다', async () => {
    const { user, onSelect } = setup();
    await user.keyboard('{Enter}{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(within(document.body).getByRole('button', { name: Menu === PcAddMenu ? '뒤' : '추가' })).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
