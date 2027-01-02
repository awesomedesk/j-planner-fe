import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem, type MockRequest, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import MemoInlineEditor from '@components/memo/MemoInlineEditor';
import NoticeCenter from '@components/notice/NoticeCenter';
import { selectDataRevision } from '@store/slices/calendarSlice';
import { showNotice } from '@store/slices/noticeSlice';
import { apiClient } from '@utils/api';
import { forgetAccountTicket } from '@utils/api/accountTicket';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';
import { goTo } from '@utils/navigation';

import RequireLogin from '../RequireLogin';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => window.location.pathname + window.location.search }));

/** 화면을 연 회원인지 확인하며 쓰기 (US-44, D-153·158·162·171, 08 13-9, #558) */
const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const OTHER = { ...ME, email: 'other@example.com', name: '다른 회원' };
const EXPIRED = () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요');
const CHANGED = () => problem(409, 'ACCOUNT_CHANGED', '다른 계정으로 바뀌어 요청을 처리하지 않았어요.');
const OUTDATED = () => problem(428, 'CLIENT_UPDATE_REQUIRED', '이 화면은 예전 버전이라 쓸 수 없어요.');
const DOWN = () => problem(503, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.');
type Reply = MockResponse | Promise<MockResponse>;
type User = ReturnType<typeof renderWithStore>['user'];

const TITLE = {
  login: '계속하려면 다시 로그인해 주세요',
  relogin: '원래 계정으로 다시 로그인',
  other: '로그인한 계정이 바뀌었어요',
  checking: '계정을 확인하고 있어요',
  failed: '계정을 확인하지 못했어요',
  unsupported: '작업을 멈췄어요',
  outdated: '이 화면은 예전 버전이라 쓸 수 없어요',
  discard: '쓰던 내용을 버릴까요?',
};

function Writer() {
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  useUnsavedWarning(text !== '');
  const save = () =>
    apiClient.post('/todos', { title: text }).then(
      () => setResult('저장됨'),
      () => setResult('저장 실패')
    );
  return (
    <div>
      <label>
        쓰던 내용
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <label>
        새 비밀번호
        <input type="password" />
      </label>
      <button type="button" onClick={save}>
        저장
      </button>
      <p>{result}</p>
    </div>
  );
}

/** 지금 세션이 누구인지에 따라 답하는 서버. check로 전용 확인의 답을 바꾼다 */
const server = (extra: Record<string, (req: MockRequest) => Reply> = {}) => {
  const now = { session: 'A' as 'A' | 'B' | null, check: null as (() => Reply) | null };
  const answer = (body: unknown) => () => (now.session === null ? EXPIRED() : now.session === 'B' ? CHANGED() : json(200, body));
  const api = mockApi({
    'GET /auth/csrf': () => json(204),
    'GET /me': () => (now.session === null ? EXPIRED() : json(200, now.session === 'A' ? ME : OTHER)),
    'GET /me/account-check': () => now.check?.() ?? (now.session === 'A' ? json(204) : answer(null)()),
    'POST /auth/login': (req) => {
      now.session = (req.body as { email: string }).email === ME.email ? 'A' : 'B';
      return json(200, now.session === 'A' ? ME : OTHER);
    },
    'POST /todos': answer({ id: 1 }),
    'GET /todos': answer([]),
    'GET /categories': answer(CATEGORIES),
    ...extra,
  });
  return { api, now, checks: () => api.calls('GET /me/account-check').length };
};

const open = async (text = '오늘 할 일', children = <Writer />, props = {}) => {
  window.history.replaceState(null, '', '/?view=day');
  const view = renderWithStore(
    <>
      <RequireLogin {...props}>{children}</RequireLogin>
      <NoticeCenter />
    </>
  );
  const field = (await screen.findByLabelText('쓰던 내용')) as HTMLInputElement;
  if (text) await view.user.type(field, text);
  return { ...view, field };
};
const card = (name: string, role: 'dialog' | 'alertdialog' = 'dialog') => screen.findByRole(role, { name });
const button = (name: string) => screen.getByRole('button', { name });
const press = (user: User, name: string) => user.click(button(name));
const settle = (ms = 30) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const signIn = async (user: User, email: string) => {
  await user.clear(screen.getByLabelText('이메일'));
  await user.type(screen.getByLabelText('이메일'), email);
  await user.type(screen.getByLabelText('비밀번호'), 'password-1234567');
  await press(user, '로그인');
};
const expectCovered = (field: HTMLElement) => {
  expect(field).not.toBeVisible();
  expect(field.closest('[inert]')).not.toBeNull();
};
const expectBack = (field: HTMLElement) =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field).toBeVisible();
  });

let visibility: DocumentVisibilityState = 'visible';
const setVisible = (isVisible: boolean) => {
  visibility = isVisible ? 'visible' : 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
};
/** 다른 탭에 갔다가 돌아온다 */
const comeBack = () =>
  act(() => {
    setVisible(false);
    setVisible(true);
  });
/** 손으로 답하는 전용 확인 */
const slowCheck = (now: ReturnType<typeof server>['now']) => {
  const answers: ((value: MockResponse) => void)[] = [];
  now.check = () => new Promise((resolve) => answers.push(resolve));
  return (index: number, value: MockResponse) =>
    act(async () => {
      await vi.waitFor(() => expect(answers.length).toBeGreaterThan(index));
      answers[index](value);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('쓰는 중 다른 회원이라는 답(409)을 받으면 (D-153·157, #558)', () => {
  it('저장: 화면과 알림을 가리고 계정을 고르게 한다. 다시 보내지 않는다', async () => {
    const { api, now } = server();
    const { user, field, store } = await open();
    act(() => void store.dispatch(showNotice('치과 예약을 지웠어요', 'info')));
    now.session = 'B';
    await press(user, '저장');
    const dialog = await card(TITLE.other);
    expect(dialog).toHaveAccessibleDescription(/^쓰던 내용은 이 계정에 저장되지 않아요\./);
    expect(button('원래 계정으로 다시 로그인')).toHaveFocus();
    expectCovered(field);
    expect(screen.queryByText('치과 예약을 지웠어요')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(OTHER.email);
    await settle();
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('조회: 쓰던 글이 없어도 가리고, 계정을 고를 때 버릴지 묻지 않는다', async () => {
    const { api, now } = server();
    const { user, field } = await open('');
    now.session = 'B';
    await act(() => apiClient.get('/todos').catch(() => undefined));
    expect(await card(TITLE.other)).toHaveAccessibleDescription('이전 화면의 내용은 가렸어요. 어느 계정으로 계속할지 골라 주세요.');
    expectCovered(field);
    const sent = api.all().length;
    await settle();
    expect(api.all()).toHaveLength(sent);
    await press(user, '이 계정으로 열기');
    expect(goTo).toHaveBeenCalledWith('/?view=day');
  });

  it('여러 요청이 함께 거절돼도 화면은 하나이고, 가린 뒤 시작한 저장은 보내지 않는다', async () => {
    const { api, now } = server();
    const { user } = await open();
    now.session = 'B';
    act(() => {
      void apiClient.get('/todos').catch(() => undefined);
      void apiClient.get('/categories').catch(() => undefined);
    });
    await press(user, '저장').catch(() => undefined);
    await card(TITLE.other);
    await settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const posts = api.calls('POST /todos').length;
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ status: 401 });
    expect(api.calls('POST /todos')).toHaveLength(posts);
  });

  it('원래 계정으로 돌아오면 글이 그대로 남고 저장은 저절로 보내지 않으며, 못 읽은 자료를 한 번 다시 읽는다', async () => {
    const { api, now } = server();
    const { user, field, store } = await open();
    const revision = selectDataRevision(store.getState());
    now.session = 'B';
    await act(() => apiClient.get('/categories').catch(() => undefined));
    await card(TITLE.other);
    expect(api.calls('GET /categories')).toHaveLength(1);
    await press(user, '원래 계정으로 다시 로그인');
    await card(TITLE.relogin);
    await signIn(user, ME.email);
    await expectBack(field);
    expect(field).toHaveValue('오늘 할 일');
    expect(api.calls('POST /todos')).toHaveLength(0);
    await waitFor(() => expect(api.calls('GET /categories')).toHaveLength(2));
    expect(selectDataRevision(store.getState())).toBe(revision + 1);
  });

  it('만료로 거절돼 기다리던 저장도, 그사이 다른 회원으로 바뀌었으면 보내지 않는다', async () => {
    const { api, now } = server();
    const { user, field } = await open();
    now.session = null;
    await press(user, '저장');
    await card(TITLE.login);
    await signIn(user, OTHER.email);
    await card(TITLE.other);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('다시 로그인해 같은 회원이라는 답을 받은 직후 또 바뀌면, 이어 보낸 저장의 409에서 다시 가린다', async () => {
    const { api, now } = server();
    const { user, field } = await open();
    now.session = null;
    await press(user, '저장');
    await card(TITLE.login);
    now.check = () => {
      now.session = 'B';
      return json(204);
    };
    await signIn(user, ME.email);
    await card(TITLE.other);
    expectCovered(field);
    await settle();
    expect(api.calls('POST /todos')).toHaveLength(2);
  });
});

describe('탭으로 돌아왔을 때 (D-162, #558)', () => {
  it('먼저 가리고 확인하며, 같은 회원이면 쓰던 화면과 초점이 돌아온다. 확인은 한 번', async () => {
    const { now, checks } = server();
    const answer = slowCheck(now);
    const { field } = await open();
    field.focus();
    comeBack();
    // 기다리지 않고 바로 가려져 있다
    expect(screen.getByRole('dialog', { name: TITLE.checking })).toBeInTheDocument();
    expect(button('확인 중…')).toHaveFocus();
    expect(button('확인 중…')).toHaveAttribute('aria-disabled', 'true');
    expectCovered(field);
    fireEvent.click(button('확인 중…'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expectCovered(field);
    await answer(0, json(204));
    await expectBack(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue('오늘 할 일');
    expect(checks()).toBe(1);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('탭을 떠나기만 하거나 창 초점만 바뀌면 묻지 않고, 시간이 지나도 저절로 묻지 않는다', async () => {
    const { checks } = server();
    await open();
    act(() => setVisible(false));
    fireEvent.focus(window);
    await settle(50);
    expect(checks()).toBe(0);
  });

  it('뒤로 가기로 되살아난 화면도 확인한다', async () => {
    const { now } = server();
    const { field } = await open();
    now.session = 'B';
    act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })));
    await card(TITLE.other);
    expectCovered(field);
  });

  it('확인하는 동안 조회는 기다렸다가 보내고, 메모 자동 저장은 보내지 않는다', async () => {
    const MEMO = { id: 7, title: '장보기', content: '우유', categoryId: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00' };
    const { api, now } = server({ 'PATCH /memos/:id': () => json(200, MEMO) });
    const answer = slowCheck(now);
    const { user } = await open(
      '',
      <>
        <Writer />
        <MemoInlineEditor memo={MEMO as never} onSaved={vi.fn()} onDeleted={vi.fn()} />
      </>
    );
    const content = screen.getByLabelText('메모 내용');
    await user.type(content, ' 계란');
    comeBack();
    const reading = apiClient.get('/todos');
    await settle(1200);
    expect(api.calls('PATCH /memos/:id')).toHaveLength(0);
    expect(api.calls('GET /todos')).toHaveLength(0);
    await answer(0, json(204));
    await expect(reading).resolves.toEqual([]);
    expect(content).toHaveValue('우유 계란');
    expect(content).toHaveFocus();
  });

  it('다른 회원이면 계정을 고르게 한다', async () => {
    const { now } = server();
    const { user, field } = await open();
    now.session = 'B';
    comeBack();
    await card(TITLE.other);
    expectCovered(field);
    await press(user, '이 계정으로 열기');
    await card(TITLE.discard, 'alertdialog');
    await press(user, '취소');
    await card(TITLE.other);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('로그인이 끝났으면 쓰던 글이 있을 때는 다시 로그인 카드, 없으면 로그인 화면으로', async () => {
    const { now } = server();
    const { field, unmount } = await open();
    now.session = null;
    comeBack();
    await card(TITLE.login);
    expectCovered(field);
    expect(goTo).not.toHaveBeenCalled();
    unmount();

    now.session = 'A';
    await open('');
    now.session = null;
    comeBack();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login?next=%2F%3Fview%3Dday'));
  });

  it('확인하는 사이 다시 나갔다 오면 앞선 답을 믿지 않고 한 번 더 묻는다', async () => {
    const { now, checks } = server();
    const answer = slowCheck(now);
    const { field } = await open();
    comeBack();
    await settle();
    comeBack();
    await answer(0, json(204));
    expectCovered(field);
    expect(checks()).toBe(2);
    await answer(1, CHANGED());
    await card(TITLE.other);
    expectCovered(field);
  });

  it('확인 중에 다른 요청이 다른 회원이라는 답을 받으면, 늦게 온 204로 풀지 않는다', async () => {
    let late: (value: MockResponse) => void = () => undefined;
    const { api, now } = server({ 'GET /todos': () => new Promise((resolve) => (late = resolve)) });
    const answer = slowCheck(now);
    const { field } = await open();
    void apiClient.get('/todos').catch(() => undefined);
    await waitFor(() => expect(api.calls('GET /todos')).toHaveLength(1));
    comeBack();
    await settle();
    await act(async () => late(CHANGED()));
    await card(TITLE.other);
    await answer(0, json(204));
    await card(TITLE.other);
    expectCovered(field);
  });

  it('돌아온 뒤에 도착한 옛 요청의 409는 바로 단정하지 않고 다시 확인한다', async () => {
    let late: (value: MockResponse) => void = () => undefined;
    const { api, checks } = server({ 'GET /todos': () => new Promise((resolve) => (late = resolve)) });
    const { field } = await open();
    void apiClient.get('/todos').catch(() => undefined);
    await waitFor(() => expect(api.calls('GET /todos')).toHaveLength(1));
    comeBack();
    await expectBack(field);
    await act(async () => late(CHANGED()));
    await expectBack(field);
    expect(checks()).toBe(2);
  });
});

describe('확인하지 못했을 때 (D-162, #558)', () => {
  const toFailed = async (text?: string) => {
    const s = server();
    const view = await open(text);
    s.now.check = DOWN;
    comeBack();
    await card(TITLE.failed);
    return { ...s, ...view };
  };

  it('가린 채 [다시 확인]만으로 계정을 확인하고, 비밀번호를 다시 받지 않는다. 저절로 다시 묻지 않는다', async () => {
    const { user, field, checks, now } = await toFailed();
    expect(await card(TITLE.failed)).toHaveAccessibleDescription(/쓰던 내용은 이 창에 남아 있어요\./);
    expect(button('다시 확인')).toHaveFocus();
    await user.keyboard('{Escape}');
    await settle(50);
    await card(TITLE.failed);
    expectCovered(field);
    expect(checks()).toBe(1);
    now.check = null;
    await press(user, '다시 확인');
    await expectBack(field);
    expect(checks()).toBe(2);
    expect(field).toHaveValue('오늘 할 일');
  });

  it('[저장하지 않고 나가기]는 버릴지 묻고, 취소하면 그 버튼으로, 확인하면 공개 소개 화면으로', async () => {
    const { user } = await toFailed();
    await press(user, '저장하지 않고 나가기');
    expect(await card(TITLE.discard, 'alertdialog')).toHaveAccessibleDescription('나가면 저장하지 않은 내용이 사라져요. 되돌릴 수 없어요.');
    expect(button('취소')).toHaveFocus();
    await user.keyboard('{Escape}');
    await card(TITLE.failed);
    expect(button('저장하지 않고 나가기')).toHaveFocus();
    expect(goTo).not.toHaveBeenCalled();
    await press(user, '저장하지 않고 나가기');
    await press(user, '버리고 나가기');
    expect(goTo).toHaveBeenCalledWith('/about');
  });

  it('쓰던 글이 없으면 [나가기]이고 묻지 않는다', async () => {
    const { user } = await toFailed('');
    await press(user, '나가기');
    expect(goTo).toHaveBeenCalledWith('/about');
  });

  it('다시 로그인한 뒤의 확인이 실패하면 풀지 않고, [다시 확인]으로 같은 회원이 되면 거절됐던 저장을 한 번만 이어 보낸다', async () => {
    const { api, now } = server();
    const { user, field } = await open();
    now.session = null;
    await press(user, '저장');
    await card(TITLE.login);
    now.check = DOWN;
    await signIn(user, ME.email);
    await card(TITLE.failed);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
    now.check = null;
    await press(user, '다시 확인');
    expect(await screen.findByText('저장됨')).toBeInTheDocument();
    await expectBack(field);
    expect(api.calls('POST /todos')).toHaveLength(2);
    expect(api.calls('POST /auth/login')).toHaveLength(1);
  });
});

describe('화면과 서버가 맞지 않을 때 (D-158, #558)', () => {
  it('앱을 열 때 서버가 확인표를 주지 않으면 회원 자료를 읽지 않고 멈춘다. [다시 확인]으로 받으면 연다', async () => {
    forgetAccountTicket();
    let isReady = false;
    const { api } = server({ 'GET /me': () => json(200, isReady ? ME : { ...ME, accountTicket: undefined }) });
    const { user } = renderWithStore(
      <RequireLogin>
        <Writer />
      </RequireLogin>
    );
    expect(await card(TITLE.unsupported)).toHaveAccessibleDescription('계정을 확인할 수 없어 작업을 멈췄어요. 잠시 후 다시 시도해 주세요.');
    expect(screen.queryByLabelText('쓰던 내용')).not.toBeInTheDocument();
    expect(button('다시 확인')).toHaveFocus();
    await settle(50);
    expect(api.all().map((r) => r.key)).toEqual(['GET /auth/csrf', 'GET /me']);
    await press(user, '다시 확인');
    await settle();
    await card(TITLE.unsupported);
    expect(button('다시 확인')).toHaveFocus();
    isReady = true;
    await press(user, '다시 확인');
    expect(await screen.findByLabelText('쓰던 내용')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('앱을 열 때 멈춘 화면의 [나가기]는 공개 소개 화면으로', async () => {
    forgetAccountTicket();
    server({ 'GET /me': () => json(200, { ...ME, accountTicket: undefined }) });
    const { user } = renderWithStore(
      <RequireLogin>
        <Writer />
      </RequireLogin>
    );
    await card(TITLE.unsupported);
    await press(user, '나가기');
    expect(goTo).toHaveBeenCalledWith('/about');
  });

  it('쓰는 중 전용 확인이 없는 서버(404)로 바뀌면 가린 채 멈춘다', async () => {
    const { now } = server();
    const { field } = await open();
    now.check = () => problem(404, 'NOT_FOUND', '없어요');
    comeBack();
    await card(TITLE.unsupported);
    expectCovered(field);
  });

  it('428: 같은 회원인지 알 수 없으므로 가린 채 알리고, 저절로 다시 보내거나 새로고침하지 않는다', async () => {
    const { api } = server({ 'POST /todos': OUTDATED });
    const { user, field } = await open();
    await press(user, '저장');
    expect(await card(TITLE.outdated)).toHaveAccessibleDescription('새로고침하면 저장하지 않은 내용이 사라질 수 있어요.');
    expectCovered(field);
    await settle();
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(goTo).not.toHaveBeenCalled();
    await press(user, '새로고침');
    await card(TITLE.discard, 'alertdialog');
    await press(user, '취소');
    await card(TITLE.outdated);
    expect(button('새로고침')).toHaveFocus();
    await press(user, '새로고침');
    await press(user, '버리고 새로고침');
    expect(goTo).toHaveBeenCalledWith('/?view=day');
  });
});

describe('내 계정 화면 (D-159, #558)', () => {
  it('다른 회원으로 바뀌면 인증 입력을 남기지 않는다: 원래 계정으로 돌아와도 빈 화면에서 시작한다', async () => {
    const { now } = server();
    const { user } = await open('', <Writer />, { keepsInput: false });
    await user.type(screen.getByLabelText('새 비밀번호'), 'secret-1234567890');
    comeBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('새 비밀번호')).toHaveValue('secret-1234567890'); // 같은 회원이면 그대로

    now.session = 'B';
    comeBack();
    await card(TITLE.other);
    expect(screen.queryByLabelText('새 비밀번호')).not.toBeInTheDocument();
    await press(user, '원래 계정으로 다시 로그인');
    await card(TITLE.relogin);
    await signIn(user, ME.email);
    expect(await screen.findByLabelText('새 비밀번호')).toHaveValue('');
  });
});
