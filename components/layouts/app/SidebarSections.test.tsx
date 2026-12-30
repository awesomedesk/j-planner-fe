import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithStore } from '@/test/render';

import SidebarSections from './SidebarSections';

describe('사이드바 섹션 내용 자리 (US-25 연결 지점)', () => {
  it('내용을 꽂은 섹션은 그 내용, 나머지는 지금처럼 빈 틀 (메모는 처음 접혀 있어 펼쳐서 본다)', async () => {
    const { user } = renderWithStore(<SidebarSections content={{ MEMO: ({ header }) => <>{header()}<p>메모 3개</p></> }} />);
    await user.click(screen.getByRole('button', { name: '메모' }));
    const memo = screen.getByRole('region', { name: '메모' });
    expect(within(memo).getByText('메모 3개')).toBeInTheDocument();
    expect(memo.querySelector('[data-placeholder]')).toBeNull();
    expect(screen.getByRole('region', { name: 'D-Day' }).querySelector('[data-placeholder]')).not.toBeNull();
  });

  it('섹션 머리 오른쪽에 내용의 버튼을 둘 수 있다 (D-055: n개 · +)', async () => {
    const { user } = renderWithStore(<SidebarSections content={{ MEMO: ({ header }) => header(<button type="button">새 메모</button>) }} />);
    await user.click(screen.getByRole('button', { name: '메모' }));
    const heading = screen.getByRole('heading', { name: '메모' });
    expect(within(heading.parentElement as HTMLElement).getByRole('button', { name: '새 메모' })).toBeInTheDocument();
  });

  it('작은 날짜 시트처럼 칸이 좁으면 머리 오른쪽 내용이 넘치지 않고 아랫줄로 내려간다 (#443)', () => {
    renderWithStore(<SidebarSections content={{ TODO: ({ header }) => header(<span>0/3</span>) }} />);
    expect(screen.getByRole('heading', { name: 'Todo' }).parentElement).toHaveClass('flex-wrap');
  });
});

describe('접힌 섹션을 펼치면 내용이 보이게 한 번 내린다 (#446 D-129)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('아래에 가려진 메모 섹션을 펼치면 사이드바 스크롤을 내리고, 접을 때는 움직이지 않는다', async () => {
    const { user } = renderWithStore(
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        <SidebarSections content={{ MEMO: ({ header }) => <>{header()}<p>메모 내용</p></> }} />
      </div>
    );
    const scroller = screen.getByTestId('scroller');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this === scroller) return { top: 0, bottom: 400 } as DOMRect;
      if (this.matches('section[aria-label="메모"]')) return { top: 380, bottom: 520 } as DOMRect;
      return { top: 0, bottom: 0 } as DOMRect;
    });
    await user.click(screen.getByRole('button', { name: '메모' }));
    expect(scroller.scrollTop).toBe(132);
    scroller.scrollTop = 10;
    await user.click(screen.getByRole('button', { name: '메모' })); // 접기
    expect(scroller.scrollTop).toBe(10);
  });
});

