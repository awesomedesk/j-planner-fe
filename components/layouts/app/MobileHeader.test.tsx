import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import MobileHeader from './MobileHeader';

const TITLE = '2026년 12월 27일 – 2027년 1월 2일';

describe('모바일 머리의 긴 기간 제목 (US-26·29, #443 PO 8222278858)', () => {
  it('확대로 좁아 제목이 여러 줄이 되면 머리 줄이 함께 높아져 기간 양끝이 잘리지 않는다', () => {
    render(<MobileHeader title={TITLE} viewMode="LIST" onChangeViewMode={vi.fn()} onToday={vi.fn()} categoryFilter={null} />);
    const heading = screen.getByRole('heading', { name: TITLE });
    const row = screen.getByRole('button', { name: '메뉴' }).parentElement;
    expect(row).toHaveClass('min-h-[52px]');
    expect(row).not.toHaveClass('h-[52px]');
    // 낱말 중간('12월'의 '월')에서 끊지 않고, 줄 길이를 고르게 가운데로
    expect(heading).toHaveClass('min-w-0', 'break-keep', 'text-balance', 'text-center');
  });

  it('설정 및 계정 버튼은 아주 좁은 화면에서도 44×44를 지킨다 (D-109, PO 8222901147)', () => {
    render(<MobileHeader title={TITLE} viewMode="LIST" onChangeViewMode={vi.fn()} onToday={vi.fn()} categoryFilter={null} />);
    const gear = screen.getByRole('button', { name: '설정 및 계정' });
    expect(gear).toHaveClass('h-11', 'w-11', 'shrink-0');
    expect(gear.className).not.toMatch(/max-\[[^\]]*\]:w-/);
  });

  it('320px를 200%로 확대한 폭에서는 이전·다음 날 버튼이 날짜 아랫줄로 내려가 겹치지 않는다 (PO 8223122872)', () => {
    render(<MobileHeader title="12월 30일 (수)" viewMode="DAY" onChangeViewMode={vi.fn()} onToday={vi.fn()} onMoveDay={vi.fn()} categoryFilter={null} />);
    const heading = screen.getByRole('heading', { name: '12월 30일 (수)' });
    expect(heading).toHaveClass('max-[189px]:order-first', 'max-[189px]:w-full');
    expect(heading.parentElement).toHaveClass('max-[189px]:flex-wrap');
    // 보이는 순서와 Tab 순서: 메뉴 → 이전 날 → 다음 날 → 설정
    const row = heading.parentElement?.parentElement as HTMLElement;
    expect(within(row).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['메뉴', '이전 날', '다음 날', '설정 및 계정']);
  });
});
