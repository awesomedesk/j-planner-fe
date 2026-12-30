import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import PcHeader from './PcHeader';

const FULL = '2026년 12월 27일 – 2027년 1월 2일';
const SHORT = '2026.12.27 – 2027.1.2';
const setup = (title: string, shortTitle?: string) =>
  render(
    <PcHeader title={title} shortTitle={shortTitle} viewMode="WEEK" onChangeViewMode={vi.fn()} onMove={vi.fn()} onToday={vi.fn()} onSelectAdd={vi.fn()} categoryFilter={null} />
  );

describe('PC·태블릿 머리의 긴 기간 제목 (#504)', () => {
  it('1100px 미만은 짧은 날짜를 보여 주고, 화면 읽기에는 폭과 관계없이 전체 날짜가 남는다', () => {
    setup(FULL, SHORT);
    expect(screen.getByRole('heading', { name: FULL })).toBeInTheDocument();
    const short = screen.getByText(SHORT);
    expect(short).toHaveAttribute('aria-hidden', 'true');
    expect(short).toHaveClass('min-[1100px]:hidden');
    expect(screen.getByText(FULL)).toHaveClass('sr-only', 'min-[1100px]:not-sr-only');
  });

  it('짧은 제목이 없으면 제목 하나만 그린다', () => {
    setup('9월 20일 – 26일');
    expect(screen.getByRole('heading')).toHaveTextContent(/^9월 20일 – 26일$/);
  });

  it('오른쪽 버튼 묶음은 자리가 모자라도 눌려서 두 줄이 되지 않는다', () => {
    setup(FULL, SHORT);
    expect(screen.getByRole('group', { name: '보기 전환' }).parentElement).toHaveClass('shrink-0');
  });
});
