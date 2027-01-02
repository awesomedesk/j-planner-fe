import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem, type MockRequest, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { installBroadcast } from '@/test/broadcast';
import CategoryManagerDialog from '@components/category/CategoryManagerDialog';
import NoticeCenter from '@components/notice/NoticeCenter';
import { apiClient } from '@utils/api';
import { forgetUnknownWrites } from '@utils/api/client';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';
import { goTo } from '@utils/navigation';

import RequireLogin from '../RequireLogin';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => window.location.pathname + window.location.search }));

/** 다른 탭에서 로그인이 바뀌었다는 알림을 받은 숨은 탭 (US-44, D-180, #539) */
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

let tabs: ReturnType<typeof installBroadcast>;
beforeEach(() => {
  vi.mocked(goTo).mockClear();
  visibility = 'visible';
  tabs = installBroadcast();
  window.sessionStorage.clear();
  forgetUnknownWrites();
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** 다른 탭에서 로그인이 바뀌었다고 알린다 */
const announce = (times = 1) =>
  act(async () => {
    const other = new BroadcastChannel('jp:login');
    for (let i = 0; i < times; i += 1) other.postMessage('changed');
    await new Promise((resolve) => setTimeout(resolve, 20));
    other.close();
  });
const hide = () => act(() => setVisible(false));
const returnToTab = () => act(() => setVisible(true));
const HERE = '/?view=day';

describe('쓰던 글이 없는 숨은 탭', () => {
  it.each([
    ['다른 회원(409)', 'B' as const],
    ['로그인 안 됨(401)', null],
  ])('%s: 확인을 한 번 하고, 숨어 있는 동안 지금 주소로 새로 연다', async (_, session) => {
    const { now, checks } = server();
    await open('');
    hide();
    now.session = session;
    await announce();
    expect(checks()).toBe(1);
    expect(vi.mocked(goTo).mock.calls).toEqual([[HERE]]);
  });

  it('같은 회원(204)이면 그대로 둔다', async () => {
    const { checks } = server();
    const { field } = await open('');
    hide();
    await announce();
    expect(checks()).toBe(1);
    expect(goTo).not.toHaveBeenCalled();
    expect(field).toBeVisible();
  });

  it.each([
    ['428', OUTDATED],
    ['503', DOWN],
    ['연결 실패', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('확인하지 못하면(%s) 새로 열지 않고, 돌아왔을 때의 확인에 맡긴다', async (_, reply) => {
    const { now, checks } = server();
    const { field } = await open('');
    hide();
    now.check = reply as () => Reply;
    await announce();
    expect(goTo).not.toHaveBeenCalled();
    now.check = null;
    now.session = 'B';
    returnToTab();
    await card(TITLE.other);
    expectCovered(field);
    expect(checks()).toBe(2);
  });

  it('알림이 여러 번 와도, 확인 중에 더 와도 새로 열기는 한 번이고 마지막 상태로 정한다', async () => {
    const { now, checks } = server();
    const answer = slowCheck(now);
    await open('');
    hide();
    await announce(3);
    await answer(0, CHANGED());
    expect(goTo).not.toHaveBeenCalled();
    await answer(1, CHANGED());
    expect(checks()).toBe(2);
    await announce(2);
    expect(vi.mocked(goTo).mock.calls).toEqual([[HERE]]);
    expect(checks()).toBe(2);
  });

  it('새로 연 탭은 다시 알리지 않는다 (구글 로그인 표시가 남아 있어도)', async () => {
    const { now } = server();
    const first = await open('');
    window.sessionStorage.setItem('jp.login.google', '1');
    hide();
    now.session = 'B';
    await announce();
    expect(goTo).toHaveBeenCalledTimes(1);
    first.unmount();
    tabs.sent.length = 0;
    await open('');
    await settle();
    expect(tabs.sent).toEqual([]);
  });

  it('확인하는 사이 탭이 다시 보이면 새로 열지 않고, 가린 뒤 다시 확인한다', async () => {
    const { now, checks } = server();
    const answer = slowCheck(now);
    const { field } = await open('');
    hide();
    await announce();
    returnToTab();
    expectCovered(field);
    await answer(0, CHANGED());
    expect(goTo).not.toHaveBeenCalled();
    await answer(1, CHANGED());
    await card(TITLE.other);
    expect(checks()).toBe(2);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('확인하는 사이 입력이 시작되면 새로 열지 않고 가린다', async () => {
    const { now } = server();
    const answer = slowCheck(now);
    const { field } = await open('');
    hide();
    await announce();
    fireEvent.change(field, { target: { value: '새 글' } });
    await answer(0, CHANGED());
    expect(goTo).not.toHaveBeenCalled();
    expectCovered(field);
    expect(field).toHaveValue('새 글');
  });

  it("보이던 '계정이 바뀌었어요' 카드에 쓰던 글이 없었으면, 숨은 뒤 온 알림으로 새로 연다", async () => {
    const { now } = server();
    await open('');
    now.session = 'B';
    await act(() => apiClient.get('/todos').catch(() => undefined));
    await card(TITLE.other);
    hide();
    await announce();
    expect(vi.mocked(goTo).mock.calls).toEqual([[HERE]]);
  });
});

describe('쓰던 글이 있는 숨은 탭', () => {
  it.each([
    ['다른 회원(409)', 'B' as const, TITLE.other],
    ['로그인 안 됨(401)', null, TITLE.login],
  ])('%s: 새로 열지 않고 가려 두며, 돌아오면 기존 카드가 나오고 글이 남는다', async (_, session, title) => {
    const { api, now } = server();
    const { field } = await open();
    hide();
    now.session = session;
    await announce();
    expectCovered(field);
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ status: 401 });
    expect(api.calls('POST /todos')).toHaveLength(0);
    returnToTab();
    await card(title);
    expectCovered(field);
    expect(field).toHaveValue('오늘 할 일');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('가려 둔 뒤 원래 회원으로 다시 로그인했으면, 돌아와 확인하고 쓰던 화면을 되살린다', async () => {
    const { now } = server();
    const { field } = await open();
    hide();
    now.session = null;
    await announce();
    now.session = 'A';
    await announce();
    expectCovered(field);
    returnToTab();
    await expectBack(field);
    expect(field).toHaveValue('오늘 할 일');
  });

  it('같은 회원(204)이거나 확인하지 못하면 그대로 둔다', async () => {
    const { now } = server();
    const { field } = await open();
    hide();
    await announce();
    now.check = DOWN;
    await announce();
    expect(field).toBeVisible();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('저장을 보내고 답을 기다리는 중이면 새로 열지 않는다', async () => {
    let finish: (value: MockResponse) => void = () => undefined;
    const { now } = server({ 'PATCH /todos/:id': () => new Promise((resolve) => (finish = resolve)) });
    const { field } = await open('');
    void apiClient.patch('/todos/1', { completed: true }).catch(() => undefined);
    await settle();
    hide();
    now.session = 'B';
    await announce();
    expect(goTo).not.toHaveBeenCalled();
    expectCovered(field);
    await act(async () => finish(CHANGED()));
  });

  it('저장 결과를 모르면 새로 열지 않는다', async () => {
    const { now } = server({ 'PATCH /todos/:id': () => problem(504, 'GATEWAY_TIMEOUT', '응답 없음') });
    const { field } = await open('');
    await act(() => apiClient.patch('/todos/1', { completed: true }).catch(() => undefined));
    hide();
    now.session = 'B';
    await announce();
    expect(goTo).not.toHaveBeenCalled();
    expectCovered(field);
  });

  it('실패해서 남은 글이 있으면 새로 열지 않는다', async () => {
    const { now } = server({ 'POST /todos': () => problem(500, 'INTERNAL_ERROR', '서버 오류') });
    const { user, field } = await open();
    await press(user, '저장');
    await screen.findByText('저장 실패');
    hide();
    now.session = 'B';
    await announce();
    expect(goTo).not.toHaveBeenCalled();
    expect(field).toHaveValue('오늘 할 일');
  });

  it('카테고리 이름을 쓰던 중이면 새로 열지 않는다', async () => {
    const { now } = server();
    const { user } = await open(
      '',
      <>
        <Writer />
        <CategoryManagerDialog onClose={vi.fn()} />
      </>
    );
    const name = screen.getByRole('textbox', { name: '이름' });
    await user.type(name, '여행');
    hide();
    now.session = 'B';
    await announce();
    expect(goTo).not.toHaveBeenCalled();
    expect(name).toHaveValue('여행');
  });
});

describe('그 밖의 탭', () => {
  it('보이는 탭은 바꾸지도 묻지도 않는다 (D-176)', async () => {
    const { now, checks } = server();
    const { field } = await open('');
    now.session = 'B';
    await announce();
    expect(checks()).toBe(0);
    expect(goTo).not.toHaveBeenCalled();
    expect(field).toBeVisible();
  });

  it('화면을 떠나면 더 듣지 않는다', async () => {
    server();
    const { unmount } = await open('');
    expect(tabs.listening()).toBe(1);
    unmount();
    expect(tabs.listening()).toBe(0);
  });

  it('알리는 기능이 없는 브라우저에서는 돌아왔을 때의 확인만 한다', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const { now } = server();
    const { field } = await open('');
    now.session = 'B';
    comeBack();
    await card(TITLE.other);
    expectCovered(field);
  });

  it('구글 로그인을 마치고 연 탭은 한 번 알린다', async () => {
    server();
    window.sessionStorage.setItem('jp.login.google', '1');
    await open('');
    await settle();
    expect(tabs.sent).toEqual(['changed']);
  });
});
