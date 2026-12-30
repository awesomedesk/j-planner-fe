import { useRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { useFocusTrap } from './useFocusTrap';

function Modal({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label={name}>
      <h2 tabIndex={-1}>{name} 제목</h2>
      <button>{name} 처음</button>
      <button>{name} 끝</button>
    </div>
  );
}

describe('초점 가두기 (D-117, #504)', () => {
  it('제목에 초점이 있을 때 Shift+Tab도 창 밖으로 나가지 않고 마지막 항목으로', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>뒤 화면</button>
        <Modal name="창" />
      </>
    );
    screen.getByRole('heading', { name: '창 제목' }).focus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: '창 끝' })).toHaveFocus();
  });

  it('뒤에 뜬 창이 있으면 그 창 안에서만 돈다', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Modal name="아래" />
        <Modal name="위" />
      </>
    );
    screen.getByRole('button', { name: '위 끝' }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: '위 처음' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: '위 끝' })).toHaveFocus();
  });
});
