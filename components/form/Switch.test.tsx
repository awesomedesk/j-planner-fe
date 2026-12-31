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
