import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import DialogFrame, { useDialogRequestClose } from './DialogFrame';

function CancelButton() {
  const requestClose = useDialogRequestClose();
  return (
    <button type="button" onClick={requestClose}>
      취소
    </button>
  );
}

const renderDialog = (isDirty: boolean) => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <DialogFrame title="일정 추가" onClose={onClose} isDirty={isDirty}>
      <CancelButton />
    </DialogFrame>
  );
  return { onClose, user };
};

describe('입력·관리 창 닫기 (D-037, D-039)', () => {
  it('바꾼 것이 없으면 바깥을 누르면 바로 닫힌다', async () => {
    const { onClose, user } = renderDialog(false);
    await user.click(screen.getByTestId('dialog-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('바꾼 것이 있으면 바깥 클릭 → "작성을 취소할까요?" 확인 창', async () => {
    const { onClose, user } = renderDialog(true);
    await user.click(screen.getByTestId('dialog-backdrop'));
    expect(screen.getByRole('alertdialog', { name: '작성을 취소할까요?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('[계속 작성]은 확인 창만 닫고, [작성 취소]는 창을 닫는다 (D-039 문구)', async () => {
    const { onClose, user } = renderDialog(true);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    await user.click(screen.getByRole('button', { name: '계속 작성' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '뒤로' }));
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc·창 안 취소 버튼도 같은 확인을 거친다', async () => {
    const { onClose, user } = renderDialog(true);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('입력 창의 초점 관리 (US-44, #509)', () => {
  function Page() {
    const [isOpen, setIsOpen] = useState(false);
    const [text, setText] = useState('');
    const [hasExtra, setHasExtra] = useState(true);
    return (
      <>
        <button onClick={() => setIsOpen(true)}>열기</button>
        {isOpen && (
          <DialogFrame title="메모" onClose={() => setIsOpen(false)} isDirty={text !== ''}>
            <input aria-label="제목" value={text} onChange={(e) => setText(e.target.value)} />
            {hasExtra && <button onClick={() => setHasExtra(false)}>사라지는 버튼</button>}
          </DialogFrame>
        )}
      </>
    );
  }
  const open = async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole('button', { name: '열기' }));
    return { user, dialog: screen.getByRole('dialog', { name: '메모' }) };
  };

  it('첫 칸에 초점을 주지 않는 창은 제목으로 가서 휴대폰 키보드가 뜨지 않고, 닫으면 연 버튼으로', async () => {
    const { user } = await open();
    expect(screen.getByRole('heading', { name: '메모' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: '열기' })).toHaveFocus();
  });

  it('Tab·Shift+Tab이 창 안에서만 돈다', async () => {
    const { user, dialog } = await open();
    for (const shift of [false, false, false, false, false, true, true, true, true, true, true]) {
      await user.tab({ shift });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it.each(['닫기', '뒤로', 'Esc', '바깥'])("%s로 닫으려다 [계속 작성]하면 쓰던 칸으로", async (how) => {
    const { user } = await open();
    await user.type(screen.getByRole('textbox', { name: '제목' }), '책');
    if (how === 'Esc') await user.keyboard('{Escape}');
    else if (how === '바깥') await user.click(screen.getByTestId('dialog-backdrop'));
    else await user.click(screen.getByRole('button', { name: how }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '계속 작성' }));
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveFocus();
  });

  it('초점이 있던 버튼이 창 안에서 사라지면 제목으로 가서 초점을 잃지 않는다', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: '사라지는 버튼' }));
    expect(await screen.findByRole('heading', { name: '메모' })).toHaveFocus();
  });
});
