import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import Switch from './Switch';

function Sample() {
  const [checked, setChecked] = useState(false);
  return <Switch aria-label="종일" checked={checked} onChange={(event) => setChecked(event.target.checked)} />;
}

it('함께 쓰는 스위치: 누르기와 스페이스로 켜고 끈다 (#521, D-150)', async () => {
  const user = userEvent.setup();
  render(<Sample />);
  const toggle = screen.getByRole('switch', { name: '종일' });
  expect(toggle).not.toBeChecked();
  await user.click(toggle);
  expect(toggle).toBeChecked();
  await user.keyboard(' ');
  expect(toggle).not.toBeChecked();
});

it('스위치의 크기와 손잡이 위치는 모두 글자 크기를 따라 함께 커진다 (200%에서 손잡이가 벗어나지 않음, #549)', () => {
  render(<Sample />);
  // jsdom은 배치를 계산하지 않아서, 글자 크기를 따르지 않는 px 크기가 섞이지 않았는지만 본다
  expect(screen.getByRole('switch', { name: '종일' }).className).not.toMatch(/(?:^|[\s:])(?:h|w|left|top)-\[[\d.]+px\]/);
});
