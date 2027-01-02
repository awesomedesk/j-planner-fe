import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import RequireLogin from '@components/auth/RequireLogin';
import { selectDiaryDates } from '@store/slices/diarySlice';
import { hasUnsaved } from '@utils/unsavedWarning';

import DiaryDialog from './DiaryDialog';
import DiaryTab from './DiaryTab';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => '/' }));

const DATE = '2026-11-12';
const PATH = `/diaries/${DATE}`;
const OPENED = '처음 글';
const OTHER = '다른 창에서 고친 글';
const CHANGED = '다른 곳에서 이날 일기를 고쳤어요';
const DELETED = '다른 곳에서 이날 일기를 지웠어요';
const WRITTEN = '다른 곳에서 이날 일기를 썼어요';
const SAVE_CHECK_FAILED = '저장된 일기를 확인하지 못해 저장하지 않았어요. 쓴 글은 그대로예요.';
const DELETE_CHECK_FAILED = '저장된 일기를 확인하지 못해 지우지 않았어요. 쓴 글은 그대로예요.';
const diary = (content: string) => ({ date: DATE, content, updatedAt: '2026-11-12T22:00:00' });
const notFound = () => problem(404, 'NOT_FOUND', '찾을 수 없어요.');

beforeEach(() => setViewportWidth(1440));

/** 일기 하나를 가진 서버. `state.text`를 바꾸면 다른 창에서 고친 것, `state.read`는 다음 읽기의 응답 */
const open = async (kind: 'dialog' | 'tab', initial: string | null = OPENED) => {
  const state: { text: string | null; read: (() => MockResponse | Promise<MockResponse>) | null } = { text: initial, read: null };
  const api = mockApi({
    'GET /categories': () => json(200, []),
    'GET /todos': () => json(200, []),
    [`GET ${PATH}`]: () => state.read?.() ?? (state.text === null ? notFound() : json(200, diary(state.text))),
    [`PUT ${PATH}`]: (req) => {
      state.text = (req.body as { content: string }).content;
      return json(200, diary(state.text));
    },
    [`DELETE ${PATH}`]: () => {
      state.text = null;
      return json(204);
    },
  });
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  const view = renderWithStore(
    kind === 'dialog' ? <DiaryDialog date={DATE} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} /> : <DiaryTab date={DATE} />
  );
  await waitFor(() => expect(content()).toBeEnabled());
  const count = (method: string) => api.calls(`${method} ${PATH}`).length;
  return { ...view, state, count, onClose, onSaved, onDeleted };
};

const content = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: '일기 내용' });
/** 창 아래(PC)나 탭의 버튼 */
const button = (name: string) => screen.getAllByRole('button', { name }).at(-1) as HTMLElement;
const confirm = (name: string) => screen.findByRole('alertdialog', { name });
const confirmButton = (name: string) => within(screen.getByRole('alertdialog')).getByRole('button', { name });
const write = async (user: Awaited<ReturnType<typeof open>>['user'], text: string) => {
  await user.clear(content());
  await user.type(content(), text);
};

describe.each(['dialog', 'tab'] as const)('일기를 두 곳에서 고칠 때 (US-24, D-166 · v1.15, #549) — %s', (kind) => {
  it('저장 직전 다시 읽는 동안: [확인 중…]에 초점, 글은 읽기 전용, 한 번만 보낸다', async () => {
    const { user, state, count } = await open(kind);
    await write(user, '내 글');
    const reads = count('GET');
    let answer: (response: MockResponse) => void = () => undefined;
    state.read = () => new Promise((resolve) => (answer = resolve));
    await user.click(button('저장'));
    const checking = button('확인 중…');
    expect(checking).toHaveAttribute('aria-disabled', 'true');
    expect(checking).toHaveFocus();
    expect(content()).toHaveAttribute('readonly');
    expect(screen.getByText('저장된 일기를 확인하고 있어요.')).toHaveAttribute('role', 'status');
    await user.click(checking);
    await user.click(button('삭제'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(count('GET')).toBe(reads + 1);
    state.read = null;
    await act(async () => answer(json(200, diary(OPENED))));
    await waitFor(() => expect(state.text).toBe('내 글'));
    expect(count('PUT')).toBe(1);
  });

  it('다른 곳에서 고쳤으면 저장하지 않고 묻는다. 첫 초점은 [저장된 글 보기], Esc는 취소 → [저장] 초점', async () => {
    const { user, state, count, onClose } = await open(kind);
    await write(user, '내 글');
    state.text = OTHER;
    await user.click(button('저장'));
    const window = await confirm(CHANGED);
    expect(window).toHaveAccessibleDescription('아직 저장하지 않았어요. 내 글로 저장하면 다른 곳에서 쓴 글은 사라져요.');
    expect(within(window).getAllByRole('button').map((b) => b.textContent)).toEqual(['저장된 글 보기', '내 글로 저장', '취소']);
    expect(confirmButton('저장된 글 보기')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(button('저장')).toHaveFocus();
    expect(content()).toHaveValue('내 글');
    expect(onClose).not.toHaveBeenCalled();
    expect(count('PUT')).toBe(0);
    // 취소한 뒤 다시 저장해도 또 묻는다
    await user.click(button('저장'));
    expect(await confirm(CHANGED)).toBeInTheDocument();
  });

  it('[저장된 글 보기]: 두 글을 함께 보이고 저장된 글에 초점. [내 글로 저장]하면 내 글이 남는다', async () => {
    const { user, state, count } = await open(kind);
    await write(user, '내 글');
    state.text = OTHER;
    await user.click(button('저장'));
    await confirm(CHANGED);
    await user.click(confirmButton('저장된 글 보기'));
    const window = screen.getByRole('alertdialog', { name: CHANGED });
    expect(window).toHaveAccessibleDescription('고르지 않은 글은 사라져요.');
    expect(within(window).getByRole('region', { name: '저장된 글' })).toHaveTextContent(OTHER);
    expect(within(window).getByRole('region', { name: '저장된 글' })).toHaveFocus();
    expect(within(window).getByRole('region', { name: '내가 쓴 글' })).toHaveTextContent('내 글');
    expect(within(window).getAllByRole('button').map((b) => b.textContent)).toEqual(['내 글로 저장', '저장된 글 남기기', '취소']);
    await user.click(confirmButton('내 글로 저장'));
    await waitFor(() => expect(state.text).toBe('내 글'));
    expect(count('PUT')).toBe(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('[저장된 글 남기기]: 글 칸이 저장된 글이 되고 저장된 상태다. 저장 요청은 없다', async () => {
    const { user, state, count, store } = await open(kind);
    await write(user, '내 글');
    state.text = OTHER;
    await user.click(button('저장'));
    await confirm(CHANGED);
    await user.click(confirmButton('저장된 글 보기'));
    await user.click(confirmButton('저장된 글 남기기'));
    expect(content()).toHaveValue(OTHER);
    expect(content()).toHaveFocus();
    expect(screen.getByText('저장된 글을 남겼어요.')).toHaveAttribute('role', 'status');
    expect(hasUnsaved()).toBe(false);
    expect(selectDiaryDates(store.getState()).has(DATE)).toBe(true);
    expect(count('PUT')).toBe(0);
    await user.type(content(), '!');
    expect(screen.queryByText('저장된 글을 남겼어요.')).not.toBeInTheDocument();
  });

  it('확인하는 사이 또 바뀌었으면 새 글로 다시 묻는다', async () => {
    const { user, state, count } = await open(kind);
    await write(user, '내 글');
    state.text = OTHER;
    await user.click(button('저장'));
    await confirm(CHANGED);
    state.text = '또 고친 글';
    await user.click(confirmButton('내 글로 저장'));
    await waitFor(() => expect(confirmButton('저장된 글 보기')).toHaveFocus());
    await user.click(confirmButton('저장된 글 보기'));
    expect(screen.getByRole('region', { name: '저장된 글' })).toHaveTextContent('또 고친 글');
    expect(count('PUT')).toBe(0);
  });

  it('다른 곳에서 지웠으면 [새로 저장]·[취소], 첫 초점은 취소', async () => {
    const { user, state } = await open(kind);
    await write(user, '내 글');
    state.text = null;
    await user.click(button('저장'));
    const window = await confirm(DELETED);
    expect(window).toHaveAccessibleDescription('새로 저장하면 지금 쓴 글로 다시 만들어요.');
    expect(confirmButton('취소')).toHaveFocus();
    await user.click(confirmButton('새로 저장'));
    await waitFor(() => expect(state.text).toBe('내 글'));
  });

  it('열 때 없던 일기를 다른 곳에서 썼으면 제목이 "썼어요"', async () => {
    const { user, state, count } = await open(kind, null);
    await write(user, '내 글');
    state.text = OTHER;
    await user.click(button('저장'));
    expect(await confirm(WRITTEN)).toBeInTheDocument();
    await user.click(confirmButton('저장된 글 보기'));
    expect(screen.getByRole('alertdialog', { name: WRITTEN })).toBeInTheDocument();
    expect(count('PUT')).toBe(0);
  });

  it('저장된 글이 내 글과 같으면 묻지 않고 저장된 것으로 본다', async () => {
    const { user, state, count } = await open(kind);
    await write(user, '같은 글');
    state.text = '같은 글';
    await user.click(button('저장'));
    await waitFor(() => expect(hasUnsaved()).toBe(false));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(count('PUT')).toBe(0);
  });

  it('다시 읽기에 실패하면 저장하지 않고 알린다. 누른 버튼에 초점, 다시 누르면 재시도', async () => {
    const { user, state, count } = await open(kind);
    await write(user, '내 글');
    state.read = () => problem(500, 'INTERNAL_ERROR', '서버 오류');
    await user.click(button('저장'));
    expect(await screen.findByText(SAVE_CHECK_FAILED)).toHaveAttribute('role', 'alert');
    expect(button('저장')).toHaveFocus();
    expect(content()).toHaveValue('내 글');
    expect(content()).not.toHaveAttribute('readonly');
    expect(count('PUT')).toBe(0);
    state.read = null;
    await user.click(button('저장'));
    await waitFor(() => expect(state.text).toBe('내 글'));
    expect(screen.queryByText(SAVE_CHECK_FAILED)).not.toBeInTheDocument();
  });

  describe('지울 때', () => {
    const askDelete = async (user: Awaited<ReturnType<typeof open>>['user']) => {
      await user.click(button('삭제'));
      await confirm('이날 일기를 지울까요?');
      await user.click(confirmButton('삭제'));
    };

    it('다른 곳에서 고쳤으면 지우지 않고 묻는다. 취소하면 [삭제] 초점', async () => {
      const { user, state, count } = await open(kind);
      state.text = OTHER;
      await askDelete(user);
      const window = await confirm(CHANGED);
      expect(window).toHaveAccessibleDescription('아직 지우지 않았어요. 그래도 지우면 다른 곳에서 쓴 글도 사라져요.');
      expect(confirmButton('저장된 글 보기')).toHaveFocus();
      await user.click(confirmButton('취소'));
      await waitFor(() => expect(button('삭제')).toHaveFocus());
      expect(count('DELETE')).toBe(0);
    });

    it('본 뒤 [그래도 지우기]하면 지운다', async () => {
      const { user, state, store } = await open(kind);
      state.text = OTHER;
      await askDelete(user);
      await confirm(CHANGED);
      await user.click(confirmButton('저장된 글 보기'));
      expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription('지우면 두 글 모두 남지 않아요.');
      expect(screen.getByRole('region', { name: '지우려던 화면의 글' })).toHaveTextContent(OPENED);
      await user.click(confirmButton('그래도 지우기'));
      await waitFor(() => expect(state.text).toBeNull());
      await waitFor(() => expect(selectDiaryDates(store.getState()).has(DATE)).toBe(false));
    });

    it('이미 지워졌으면 묻지 않고 지운 것으로 본다', async () => {
      const { user, state, count, onDeleted } = await open(kind);
      state.text = null;
      await askDelete(user);
      if (kind === 'dialog') await waitFor(() => expect(onDeleted).toHaveBeenCalled());
      else await waitFor(() => expect(content()).toHaveValue(''));
      expect(count('DELETE')).toBe(0);
    });

    it('다시 읽기에 실패하면 지우지 않고 알린다. [삭제] 초점', async () => {
      const { user, state, count } = await open(kind);
      state.read = () => problem(500, 'INTERNAL_ERROR', '서버 오류');
      await askDelete(user);
      expect(await screen.findByText(DELETE_CHECK_FAILED)).toHaveAttribute('role', 'alert');
      expect(button('삭제')).toHaveFocus();
      expect(count('DELETE')).toBe(0);
    });
  });
});

describe('일기 창을 다시 읽는 동안 닫으면 (D-037·166, #549)', () => {
  const press = async () => {
    const view = await open('dialog');
    let answer: (response: MockResponse) => void = () => undefined;
    view.state.read = () => new Promise((resolve) => (answer = resolve));
    return { ...view, finish: (text: string) => act(async () => answer(json(200, diary(text)))) };
  };

  it('작성을 취소했으면 저장을 보내지 않는다', async () => {
    const { user, state, count, unmount, onSaved, finish } = await press();
    await write(user, '내 글');
    await user.click(button('저장'));
    unmount();
    await finish(OPENED);
    expect([state.text, count('PUT')]).toEqual([OPENED, 0]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('지우기로 한 것은 이어서 지우고, 다른 곳에서 고쳤으면 지우지 않고 화면 아래에 알린다', async () => {
    const pressDelete = async () => {
      const view = await press();
      await view.user.click(button('삭제'));
      await view.user.click(confirmButton('삭제'));
      view.unmount();
      return view;
    };
    const same = await pressDelete();
    await same.finish(OPENED);
    await waitFor(() => expect(same.count('DELETE')).toBe(1));
    const other = await pressDelete();
    await other.finish(OTHER);
    expect(other.count('DELETE')).toBe(0);
    expect(other.store.getState().notice.items.map((n) => n.message)).toEqual(['다른 곳에서 바뀐 일기라 지우지 않았어요']);
  });
});

describe('다시 읽다가 로그인이 끝나면 (D-156·166, #549)', () => {
  const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };

  /** 저장하기 직전의 읽기가 401 → 같은 계정으로 다시 로그인. 그사이 저장된 글은 `after` */
  const expireAndSignIn = async (after: string) => {
    const state = { text: OPENED, expired: false };
    const guarded = (answer: () => MockResponse) => () => (state.expired ? problem(401, 'UNAUTHENTICATED', '로그인이 필요해요') : answer());
    const api = mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': () => json(200, ME),
      'GET /me/account-check': guarded(() => json(204)),
      'GET /todos': guarded(() => json(200, [])),
      'POST /auth/login': () => {
        Object.assign(state, { expired: false, text: after });
        return json(200, ME);
      },
      [`GET ${PATH}`]: guarded(() => json(200, diary(state.text))),
      [`PUT ${PATH}`]: (req) => {
        state.text = (req.body as { content: string }).content;
        return json(200, diary(state.text));
      },
    });
    const onSaved = vi.fn();
    const { user } = renderWithStore(
      <RequireLogin>
        <DiaryDialog date={DATE} onClose={vi.fn()} onSaved={onSaved} />
      </RequireLogin>
    );
    await waitFor(() => expect(content()).toBeEnabled());
    await write(user, '내 글');
    state.expired = true;
    await user.click(button('저장'));
    const login = await screen.findByRole('dialog', { name: '계속하려면 다시 로그인해 주세요' });
    expect(api.calls(`PUT ${PATH}`)).toHaveLength(0);
    await user.type(within(login).getByLabelText('비밀번호'), 'password-1234567');
    await user.click(within(login).getByRole('button', { name: '로그인' }));
    return { user, api, state, onSaved };
  };

  it('같은 계정으로 돌아오면 쓴 글이 남아 이어서 저장된다', async () => {
    const { api, state, onSaved } = await expireAndSignIn(OPENED);
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(state.text).toBe('내 글');
    expect(api.calls(`PUT ${PATH}`)).toHaveLength(1);
  });

  it('그사이 다른 곳에서 고쳤으면 저장하지 않고 묻는다', async () => {
    const { api, user } = await expireAndSignIn(OTHER);
    expect(await confirm(CHANGED)).toBeVisible();
    await user.click(confirmButton('취소'));
    expect(content()).toHaveValue('내 글');
    expect(api.calls(`PUT ${PATH}`)).toHaveLength(0);
  });
});
