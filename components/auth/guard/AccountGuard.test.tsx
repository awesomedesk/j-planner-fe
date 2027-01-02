import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MemoInlineEditor from '@components/memo/MemoInlineEditor';
import NoticeCenter from '@components/notice/NoticeCenter';
import { json, mockApi, problem, type MockRequest, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { showNotice } from '@store/slices/noticeSlice';
import { apiClient } from '@utils/api';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';
import { goTo } from '@utils/navigation';

import RequireLogin from '../RequireLogin';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => window.location.pathname + window.location.search }));

const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const OTHER = { ...ME, email: 'other@example.com', name: '남' };
const THIRD = { ...ME, email: 'third@example.com', name: '셋' };
const EXPIRED = () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요');
type User = ReturnType<typeof renderWithStore>['user'];

const TITLE = {
  login: '계속하려면 다시 로그인해 주세요',
  relogin: '원래 계정으로 다시 로그인',
  held: '작성하던 내용은 이 창에 남아 있어요',
  other: '로그인한 계정이 바뀌었어요',
  discard: '쓰던 내용을 버릴까요?',
};

/** 쓰던 창 흉내: 입력(바꾸면 미저장) + [저장] + 결과 한 줄 */
function Writer({ path = '/todos' }: { path?: string }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  useUnsavedWarning(text !== '');
  const save = async () => {
    try {
      await apiClient.post(path, { title: text });
      setResult(`${path} 저장됨`);
    } catch {
      setResult(`${path} 저장 실패`);
    }
  };
  return (
    <div>
      <label>
        쓰던 내용
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" onClick={save}>{`${path} 저장`}</button>
      <p>{result}</p>
    </div>
  );
}

/** 세션이 끝난 서버. 다시 로그인하면 as.me로 로그인된다 */
const expiredServer = (extra: Record<string, (req: MockRequest) => MockResponse | Promise<MockResponse>> = {}) => {
  /** member: 회원 구분(전용 확인의 답). 이메일과 따로 정할 수 있다 */
  const as = { me: ME, signedIn: false, member: undefined as 'same' | 'other' | undefined };
  const isSame = () => (as.member ? as.member === 'same' : as.me.email === ME.email);
  const data = (body: unknown) => () => (as.signedIn ? json(200, body) : EXPIRED());
  const api = mockApi({
    'GET /auth/csrf': () => json(204),
    'GET /me': () => json(200, ME),
    'POST /auth/login': () => {
      as.signedIn = true;
      return json(200, as.me);
    },
    'GET /me/account-check': () => (!as.signedIn ? EXPIRED() : isSame() ? json(204) : problem(409, 'ACCOUNT_CHANGED', '계정이 달라요')),
    'POST /todos': data({ id: 1 }),
    'POST /schedules': data({ id: 2 }),
    'GET /todos': data([]),
    ...extra,
  });
  return { api, as };
};

const open = async (children = <Writer />, text = '오늘 할 일') => {
  window.history.replaceState(null, '', '/?view=day');
  const view = renderWithStore(
    <>
      <RequireLogin>{children}</RequireLogin>
      <NoticeCenter />
    </>
  );
  const [field] = await screen.findAllByLabelText('쓰던 내용');
  if (text) await view.user.type(field, text);
  return { ...view, field: field as HTMLInputElement };
};

const card = (name: string, role: 'dialog' | 'alertdialog' = 'dialog') => screen.findByRole(role, { name });
const press = async (user: User, name: string) => user.click(screen.getByRole('button', { name }));
const signIn = async (user: User, email?: string) => {
  if (email !== undefined) {
    await user.clear(screen.getByLabelText('이메일'));
    await user.type(screen.getByLabelText('이메일'), email);
  }
  await user.type(screen.getByLabelText('비밀번호'), 'password-1234567');
  await press(user, '로그인');
};
/** 저장이 401 → 보호 화면 */
const openBySave = async (children?: Parameters<typeof open>[0]) => {
  const view = await open(children);
  await press(view.user, '/todos 저장');
  await card(TITLE.login);
  return view;
};
/** 조회가 401 → 보호 화면 */
const openByView = async (children?: Parameters<typeof open>[0]) => {
  const view = await open(children);
  let request: Promise<unknown> = Promise.resolve();
  act(() => void (request = apiClient.get('/todos')));
  request.catch(() => undefined);
  await card(TITLE.login);
  return { ...view, request };
};
const expectCovered = (field: HTMLElement) => {
  expect(field).not.toBeVisible();
  expect(field.closest('[inert]')).not.toBeNull();
};
const expectBack = (field: HTMLElement) => {
  expect(field).toBeVisible();
  expect(field.closest('[inert]')).toBeNull();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
};

beforeEach(() => vi.mocked(goTo).mockClear());
afterEach(() => window.history.replaceState(null, '', '/'));

describe('작성 중 로그인 만료 — 언제 가리나 (US-34, D-072·156·159, v1.13, #542)', () => {
  it('저장이 401이면 앱 화면 전체를 가리고 로그인 카드, 쓰던 글은 그대로 남는다', async () => {
    expiredServer();
    const { field } = await openBySave();
    const dialog = await card(TITLE.login);
    expect(dialog).toHaveAccessibleDescription('로그인이 끝났어요. 같은 계정으로 다시 로그인하면 이어서 저장해요.');
    expect(within(dialog).getByLabelText('이메일')).toHaveValue('qa@example.com');
    expect(within(dialog).getByLabelText('비밀번호')).toHaveFocus();
    expectCovered(field);
    expect(field).toHaveValue('오늘 할 일');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('쓰던 글이 있을 때 조회가 401이어도 같은 화면으로 가린다', async () => {
    expiredServer();
    const { field } = await openByView();
    expect(await card(TITLE.login)).toHaveAccessibleDescription('로그인이 끝났어요. 같은 계정으로 다시 로그인하면 쓰던 내용을 이어서 쓸 수 있어요.');
    expectCovered(field);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('쓰던 글이 없는 조회 만료는 지금처럼 로그인 화면으로', async () => {
    expiredServer();
    await open(<Writer />, '');
    await expect(apiClient.get('/todos')).rejects.toMatchObject({ status: 401 });
    expect(goTo).toHaveBeenCalledWith('/login?next=%2F%3Fview%3Dday');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['PUT', '/me/password', { newPassword: 'new-password-1234' }],
    ['PATCH', '/me', { name: '새 이름' }],
  ] as const)('내 계정의 %s %s 만료는 입력을 남기지 않고 로그인 화면으로 (인증 입력 보존 금지)', async (method, path, body) => {
    const { api } = expiredServer({ [`${method} ${path}`]: EXPIRED });
    await open(<Writer />, '');
    const request = method === 'PUT' ? apiClient.put(path, body) : apiClient.patch(path, body);
    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(goTo).toHaveBeenCalledWith('/login?next=%2F%3Fview%3Dday');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.calls(`${method} ${path}`)).toHaveLength(1);
  });

  it('조회와 저장이 함께 끝나도 화면은 하나, 설명은 저장에 맞춘다', async () => {
    const { api } = expiredServer();
    const { user } = await open(
      <>
        <Writer />
        <Writer path="/schedules" />
      </>
    );
    const reading = apiClient.get('/todos');
    fireEvent.click(screen.getByRole('button', { name: '/todos 저장' }));
    fireEvent.click(screen.getByRole('button', { name: '/schedules 저장' }));
    const dialog = await card(TITLE.login);
    await waitFor(() => expect(dialog).toHaveAccessibleDescription(/이어서 저장해요/));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await signIn(user);
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
    expect(await screen.findByText('/schedules 저장됨')).toBeInTheDocument();
    await expect(reading).resolves.toEqual([]);
    expect(api.calls('POST /todos')).toHaveLength(2);
    expect(api.calls('POST /schedules')).toHaveLength(2);
  });
});

describe('가리는 순서와 가린 동안 (D-156·158, v1.13, #542)', () => {
  const MEMO = { id: 7, title: '장보기', content: '우유', categoryId: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00' };

  it('메모를 고치던 중이면 초점이 빠져도 자동 저장을 보내지 않고, 돌아온 뒤에도 저절로 저장하지 않는다', async () => {
    const { api } = expiredServer({ 'PATCH /memos/:id': () => json(200, MEMO) });
    const { user } = await open(
      <>
        <Writer />
        <MemoInlineEditor memo={MEMO as never} onSaved={vi.fn()} onDeleted={vi.fn()} />
      </>,
      ''
    );
    const content = screen.getByLabelText('메모 내용');
    await user.type(content, ' 계란');
    act(() => void apiClient.get('/todos').catch(() => undefined));
    await card(TITLE.login);
    expect(screen.getByLabelText('비밀번호')).toHaveFocus();
    await new Promise((resolve) => setTimeout(resolve, 1200)); // 자동 저장 1초
    expect(api.calls('PATCH /memos/:id')).toHaveLength(0);
    await signIn(user);
    await waitFor(() => expect(content).toBeVisible());
    expect(content).toHaveValue('우유 계란');
    expect(content).toHaveFocus();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.calls('PATCH /memos/:id')).toHaveLength(0);
  });

  it('떠 있던 알림을 없애고, 가린 동안의 알림도 보이지 않으며 돌아온 뒤에 다시 뜨지 않는다', async () => {
    expiredServer();
    const { user, store } = await open();
    act(() => void store.dispatch(showNotice('치과 예약을 지웠어요', 'info')));
    expect(screen.getByText('치과 예약을 지웠어요')).toBeInTheDocument();
    await press(user, '/todos 저장');
    await card(TITLE.login);
    expect(screen.queryByText('치과 예약을 지웠어요')).not.toBeInTheDocument();
    act(() => void store.dispatch(showNotice('가족 모임 저장 실패')));
    expect(screen.queryByText('가족 모임 저장 실패')).not.toBeInTheDocument();
    await signIn(user);
    await screen.findByText('/todos 저장됨');
    expect(screen.queryByText('가족 모임 저장 실패')).not.toBeInTheDocument();
    act(() => void store.dispatch(showNotice('이제 보이는 알림')));
    expect(screen.getByText('이제 보이는 알림')).toBeInTheDocument();
  });

  it('가린 뒤 시작된 저장은 보내지 않고 실패, 조회는 원래 계정을 확인한 뒤에 보낸다', async () => {
    const { api } = expiredServer();
    const { user } = await openByView();
    const before = api.all().length;
    await expect(apiClient.post('/schedules', {})).rejects.toMatchObject({ status: 401 });
    const reading = apiClient.get('/todos');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.all()).toHaveLength(before);
    await signIn(user);
    await expect(reading).resolves.toEqual([]);
    expect(api.calls('POST /schedules')).toHaveLength(0);
  });

  it('키 입력과 바깥 누름이 뒤 창에 전해지지 않고, Tab은 카드 안에서 돈다', async () => {
    expiredServer();
    const keyBelow = vi.fn();
    const pressBelow = vi.fn();
    const onKey = (event: KeyboardEvent) => keyBelow(event.key);
    const { user } = await openBySave();
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', pressBelow);
    try {
      await user.tab({ shift: true });
      const dialog = await card(TITLE.login);
      for (let i = 0; i < 8; i += 1) {
        await user.tab();
        expect(dialog).toContainElement(document.activeElement as HTMLElement);
      }
      await press(user, '비밀번호 보기');
      await user.keyboard('{Escape}');
      await card(TITLE.held);
      await user.keyboard('{Escape}');
      expect(await card(TITLE.held)).toBeInTheDocument();
      expect(keyBelow).not.toHaveBeenCalled();
      expect(pressBelow).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', pressBelow);
    }
  });
});

describe('원래 계정으로 다시 로그인 (D-072·156, v1.13, #542)', () => {
  it('새 CSRF를 받고 거절됐던 저장을 한 번 이어서 하며, 쓰던 화면과 초점이 돌아온다', async () => {
    const { api } = expiredServer();
    const { user, field } = await openBySave();
    await signIn(user);
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
    expectBack(field);
    const keys = api.all().map((r) => r.key);
    expect(keys.slice(keys.indexOf('POST /todos') + 1)).toEqual(['POST /auth/login', 'GET /auth/csrf', 'GET /me/account-check', 'POST /todos']);
    expect(api.calls('POST /todos')[1].body).toEqual({ title: '오늘 할 일' });
    expect(screen.getByRole('button', { name: '/todos 저장' })).toHaveFocus();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('같은 회원인지는 이메일이 아니라 전용 확인으로 본다: 이메일을 바꾼 같은 회원이면 돌아온다 (D-171, #558)', async () => {
    const { as } = expiredServer();
    Object.assign(as, { me: { ...ME, email: 'new@example.com' }, member: 'same' });
    const { user } = await openBySave();
    await signIn(user);
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
  });

  it('이메일이 같아도 전용 확인이 다른 회원이라고 하면 가린 채 고르게 한다 (D-171, #558)', async () => {
    const { api, as } = expiredServer();
    as.member = 'other';
    const { user, field } = await openBySave();
    await signIn(user);
    await card(TITLE.other);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('조회만 만료됐으면 조회만 다시 하고 저장은 새로 만들지 않는다', async () => {
    const { api } = expiredServer();
    const { user, field, request } = await openByView();
    await signIn(user);
    await expect(request).resolves.toEqual([]);
    expectBack(field);
    expect(field).toHaveValue('오늘 할 일');
    expect(field).toHaveFocus();
    expect(api.all().filter((r) => r.method !== 'GET').map((r) => r.key)).toEqual(['POST /auth/login']);
  });

  it('로그인에 실패하면 가림은 그대로, 비밀번호 아래 한 줄과 비밀번호 초점', async () => {
    expiredServer({ 'POST /auth/login': () => problem(401, 'UNAUTHENTICATED', '이메일 또는 비밀번호가 맞지 않아요') });
    const { user, field } = await openBySave();
    await signIn(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('이메일 또는 비밀번호가 맞지 않아요');
    expect(screen.getByLabelText('비밀번호')).toHaveFocus();
    expectCovered(field);
  });
});

describe('[취소]한 뒤 (D-156·157, v1.13, #542)', () => {
  const MODES = ['버튼', 'Esc'] as const;
  it.each(MODES)('%s로 취소하면 저장은 실패로 끝나고 글은 계속 가린 채 [다시 로그인]에 초점', async (how) => {
    const { api } = expiredServer();
    const { user, field } = await openBySave();
    if (how === '버튼') await press(user, '취소');
    else await user.keyboard('{Escape}');
    expect(await card(TITLE.held)).toHaveAccessibleDescription(
      '저장하지 않았어요. 같은 계정으로 다시 로그인하면 이어서 쓸 수 있어요. 새로고침하거나 창을 닫으면 사라질 수 있어요.'
    );
    expect(screen.getByRole('button', { name: '다시 로그인' })).toHaveFocus();
    expectCovered(field);
    await waitFor(() => expect(screen.getByText('/todos 저장 실패')).toBeInTheDocument());
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('조회 만료를 취소하면 저장이 끝나지 않은 내용이라고 한다', async () => {
    expiredServer();
    const { user } = await openByView();
    await press(user, '취소');
    expect(await card(TITLE.held)).toHaveAccessibleDescription(/^저장이 끝나지 않은 내용이 있어요\./);
  });

  it('다시 로그인해도 취소한 저장은 자동으로 보내지 않고, 막혔던 조회는 다시 한다', async () => {
    const { api } = expiredServer();
    const { user, field } = await openBySave();
    const reading = apiClient.get('/todos');
    await press(user, '취소');
    await card(TITLE.held);
    await press(user, '다시 로그인');
    const dialog = await card(TITLE.login);
    expect(dialog).toHaveAccessibleDescription(/쓰던 내용을 이어서 쓸 수 있어요\.$/);
    expect(within(dialog).getByLabelText('이메일')).toHaveValue('qa@example.com');
    await signIn(user);
    await expect(reading).resolves.toEqual([]);
    expectBack(field);
    expect(field).toHaveValue('오늘 할 일');
    expect(api.calls('POST /todos')).toHaveLength(1);
    // 사용자가 다시 누르면 저장된다
    await press(user, '/todos 저장');
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
  });

  it('로그인을 보낸 뒤 취소했는데 다른 계정으로 로그인됐으면 계정이 바뀐 것으로 알린다', async () => {
    let answer: (value: MockResponse) => void = () => undefined;
    const { api, as } = expiredServer({ 'POST /auth/login': () => new Promise((resolve) => (answer = resolve)) });
    const { user, field } = await openBySave();
    await signIn(user, OTHER.email);
    await press(user, '취소');
    await card(TITLE.held);
    Object.assign(as, { signedIn: true, me: OTHER });
    await act(async () => answer(json(200, OTHER)));
    await card(TITLE.other);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('[저장하지 않고 나가기]는 버릴지 먼저 묻고 [취소]에 초점, Esc·취소는 되돌아간다', async () => {
    expiredServer();
    const { user } = await openBySave();
    await press(user, '취소');
    await card(TITLE.held);
    await press(user, '저장하지 않고 나가기');
    expect(await card(TITLE.discard, 'alertdialog')).toHaveAccessibleDescription('나가면 저장하지 않은 내용이 사라져요. 되돌릴 수 없어요.');
    expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await card(TITLE.held);
    await press(user, '저장하지 않고 나가기');
    await press(user, '취소');
    await card(TITLE.held);
    expect(goTo).not.toHaveBeenCalled();
    await press(user, '저장하지 않고 나가기');
    await press(user, '버리고 나가기');
    expect(goTo).toHaveBeenCalledWith('/login?next=%2F%3Fview%3Dday');
  });
});

describe('다른 계정으로 로그인했을 때 (D-156·157, v1.13, #542)', () => {
  const toOther = async () => {
    const server = expiredServer();
    server.as.me = OTHER;
    const view = await openBySave();
    await signIn(view.user, OTHER.email);
    await card(TITLE.other);
    return { ...server, ...view };
  };

  it('바로 열지 않고 가린 채 고르게 하며, 저장은 보내지 않는다. 이전 이메일도 보이지 않는다', async () => {
    const { api, field, user } = await toOther();
    expect(await card(TITLE.other)).toHaveAccessibleDescription('쓰던 내용은 이 계정에 저장되지 않아요. 이어서 쓰려면 원래 계정으로 다시 로그인해 주세요.');
    expect(screen.getByRole('button', { name: '원래 계정으로 다시 로그인' })).toHaveFocus();
    expectCovered(field);
    await user.keyboard('{Escape}');
    await card(TITLE.other);
    await press(user, '원래 계정으로 다시 로그인');
    const dialog = await card(TITLE.relogin);
    expect(dialog).toHaveAccessibleDescription('이 기기의 다른 탭도 로그인한 계정으로 함께 바뀌어요.');
    expect(within(dialog).getByLabelText('이메일')).toHaveValue('');
    expect(within(dialog).getByLabelText('이메일')).toHaveFocus();
    await press(user, '취소');
    await card(TITLE.other);
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(api.calls('POST /auth/logout')).toHaveLength(0);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('원래 계정으로 돌아오면 화면을 되살리되 저장은 자동으로 보내지 않는다', async () => {
    const { api, as, field, user } = await toOther();
    as.me = ME;
    await press(user, '원래 계정으로 다시 로그인');
    await signIn(user, ME.email);
    await waitFor(() => expectBack(field));
    expect(field).toHaveValue('오늘 할 일');
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('또 다른 계정이면 그대로 가리고 원래 계정이 아니라고 알린다', async () => {
    const { as, field, user } = await toOther();
    as.me = THIRD;
    await press(user, '원래 계정으로 다시 로그인');
    await signIn(user, THIRD.email);
    await card(TITLE.other);
    expect(screen.getByRole('alert')).toHaveTextContent('처음 쓰던 계정이 아니에요. 원래 계정으로 로그인해 주세요.');
    expectCovered(field);
  });

  it('[이 계정으로 열기]는 버릴지 묻고, 확인해야 새로 연다', async () => {
    const { user } = await toOther();
    await press(user, '이 계정으로 열기');
    expect(await card(TITLE.discard, 'alertdialog')).toHaveAccessibleDescription('이 계정으로 열면 저장하지 않은 내용이 사라져요. 되돌릴 수 없어요.');
    expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
    await press(user, '취소');
    await card(TITLE.other);
    expect(goTo).not.toHaveBeenCalled();
    await press(user, '이 계정으로 열기');
    await press(user, '버리고 열기');
    expect(goTo).toHaveBeenCalledWith('/?view=day');
  });

  it('쓰던 글이 없으면(체크 저장만 만료) 두 선택은 보이고 버리기 확인만 건너뛴다', async () => {
    const { as } = expiredServer();
    as.me = OTHER;
    const { user } = await open(<Writer />, '');
    await press(user, '/todos 저장');
    await card(TITLE.login);
    await signIn(user, OTHER.email);
    expect(await card(TITLE.other)).toHaveAccessibleDescription('이전 화면의 내용은 가렸어요. 어느 계정으로 계속할지 골라 주세요.');
    expect(screen.getByRole('button', { name: '원래 계정으로 다시 로그인' })).toBeInTheDocument();
    await press(user, '이 계정으로 열기');
    expect(goTo).toHaveBeenCalledWith('/?view=day');
  });

  it('카테고리 저장이 만료됐으면 입력하던 이름이 있으므로 버릴지 묻는다', async () => {
    const { as } = expiredServer({ 'POST /categories': EXPIRED });
    as.me = OTHER;
    const { user } = await open(<Writer path="/categories" />, '');
    await press(user, '/categories 저장');
    await card(TITLE.login);
    await signIn(user, OTHER.email);
    await card(TITLE.other);
    await press(user, '이 계정으로 열기');
    await card(TITLE.discard, 'alertdialog');
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe('저장 결과를 모를 때 (D-156·157, v1.13, #542)', () => {
  /** 저장 응답이 끊긴 뒤 조회가 401 */
  const unknown = async (first: () => MockResponse) => {
    const server = expiredServer({ 'POST /todos': first });
    const view = await open();
    await press(view.user, '/todos 저장');
    await screen.findByText('/todos 저장 실패');
    act(() => void apiClient.get('/todos').catch(() => undefined));
    await card(TITLE.login);
    return { ...server, ...view };
  };
  const cut = (): MockResponse => {
    throw new TypeError('Failed to fetch');
  };

  it.each([
    ['연결 끊김', cut],
    ['504', (): MockResponse => ({ status: 504, body: '', contentType: 'text/html' })],
  ])('%s: 저장하지 않았다고 단정하지 않고, 다시 로그인해도 자동으로 보내지 않는다', async (_, first) => {
    const { api, user } = await unknown(first);
    expect(await card(TITLE.login)).toHaveAccessibleDescription(
      '저장 여부를 확인하지 못했어요. 같은 계정으로 다시 로그인하면 쓰던 내용을 이어서 쓸 수 있어요.'
    );
    await press(user, '취소');
    expect(await card(TITLE.held)).toHaveAccessibleDescription(/^저장 여부를 확인하지 못했어요\./);
    await press(user, '다시 로그인');
    await signIn(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('서버가 명확히 거절했으면(400) 모르는 것이 아니다', async () => {
    await unknown(() => problem(400, 'VALIDATION_FAILED', '잘못된 값'));
    expect(await card(TITLE.login)).toHaveAccessibleDescription(/^로그인이 끝났어요\./);
  });
});

describe('무엇이 저장되지 않았는지에 따라 취소 뒤 안내가 다르다 (D-160, #542)', () => {
  const CHANGE = {
    title: '변경을 저장하지 않았어요',
    unknownTitle: '저장 여부를 확인하지 못했어요',
    again: '다시 로그인한 뒤 원하는 항목을 다시 변경해 주세요.',
    check: '다시 로그인한 뒤 바뀌었는지 확인해 주세요.',
  };
  const buttons = (dialog: HTMLElement) => within(dialog).getAllByRole('button').map((button) => button.textContent);
  /** 쓰던 글 없이 체크만 바꾸다 401 */
  const openByCheck = async (extra: Parameters<typeof expiredServer>[0] = {}) => {
    const server = expiredServer(extra);
    const view = await open(<Writer />, '');
    await press(view.user, '/todos 저장');
    await card(TITLE.login);
    return { ...server, ...view };
  };

  it.each(['버튼', 'Esc'])('체크만 바꿨으면 %s로 취소한 뒤 다시 변경하라고 하고, 없는 글을 남아 있다고 하지 않는다', async (how) => {
    const { user, field } = await openByCheck();
    expect(await card(TITLE.login)).toHaveAccessibleDescription(/이어서 저장해요\.$/);
    if (how === '버튼') await press(user, '취소');
    else await user.keyboard('{Escape}');
    const dialog = await card(CHANGE.title);
    expect(dialog).toHaveAccessibleDescription(CHANGE.again);
    expect(buttons(dialog)).toEqual(['다시 로그인', '로그인 화면으로']);
    expect(screen.getByRole('button', { name: '다시 로그인' })).toHaveFocus();
    expectCovered(field);
    await user.keyboard('{Escape}');
    expect(await card(CHANGE.title)).toBeInTheDocument();
  });

  it('체크만 바꿨으면 [로그인 화면으로]는 버릴지 묻지 않고 바로 간다', async () => {
    const { user } = await openByCheck();
    await press(user, '취소');
    await card(CHANGE.title);
    await press(user, '로그인 화면으로');
    expect(goTo).toHaveBeenCalledWith('/login?next=%2F%3Fview%3Dday');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('취소한 체크는 같은 계정으로 다시 로그인해도 보내지 않는다', async () => {
    const { api, user, field } = await openByCheck();
    await press(user, '취소');
    await card(CHANGE.title);
    await press(user, '다시 로그인');
    expect(await card(TITLE.login)).toHaveAccessibleDescription(`로그인이 끝났어요. ${CHANGE.again}`);
    await signIn(user);
    await waitFor(() => expectBack(field));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('취소하지 않으면 거절된 체크를 한 번 이어서 보낸다', async () => {
    const { api, user } = await openByCheck();
    await signIn(user);
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
    expect(api.calls('POST /todos')).toHaveLength(2);
  });

  it.each([
    ['다른 항목', '/schedules'],
    ['같은 항목', '/todos'],
  ])('%s의 앞선 저장 결과를 모르면 저장하지 않았다고 단정하지 않는다', async (_, before) => {
    let isCut = true;
    const cutOnce = () => {
      if (!isCut) return EXPIRED();
      isCut = false;
      throw new TypeError('Failed to fetch');
    };
    const { api } = expiredServer({ [`POST ${before}`]: cutOnce });
    const { user } = await open(<Writer />, '');
    await act(() => apiClient.post(before, {}).catch(() => undefined));
    await press(user, '/todos 저장');
    await card(TITLE.login);
    await press(user, '취소');
    const dialog = await card(CHANGE.unknownTitle);
    expect(dialog).toHaveAccessibleDescription(CHANGE.check);
    expect(buttons(dialog)).toEqual(['다시 로그인', '로그인 화면으로']);
    await press(user, '다시 로그인');
    expect(await card(TITLE.login)).toHaveAccessibleDescription(`저장 여부를 확인하지 못했어요. ${CHANGE.check}`);
    const sent = api.calls('POST /todos').length;
    await signIn(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls('POST /todos')).toHaveLength(sent);
  });

  it('쓰던 글이 있으면 체크가 거절돼도 글이 남아 있다고 하고 버릴지 묻는다', async () => {
    expiredServer();
    const { user } = await open(
      <>
        <Writer path="/schedules" />
        <Writer />
      </>
    );
    await press(user, '/todos 저장');
    await card(TITLE.login);
    await press(user, '취소');
    const dialog = await card(TITLE.held);
    expect(buttons(dialog)).toEqual(['다시 로그인', '저장하지 않고 나가기']);
    await press(user, '저장하지 않고 나가기');
    await card(TITLE.discard, 'alertdialog');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('카테고리 이름을 저장하다 만료됐으면 나갈 때도 버릴지 묻는다', async () => {
    expiredServer({ 'POST /categories': EXPIRED });
    const { user } = await open(<Writer path="/categories" />, '');
    await press(user, '/categories 저장');
    await card(TITLE.login);
    await press(user, '취소');
    await card(TITLE.held);
    await press(user, '저장하지 않고 나가기');
    await card(TITLE.discard, 'alertdialog');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('체크를 취소한 뒤 카테고리 저장의 거절이 늦게 와도 버릴지 묻고, 보내지 않는다', async () => {
    let answer: (value: MockResponse) => void = () => undefined;
    const { api } = expiredServer({ 'POST /categories': () => new Promise((resolve) => (answer = resolve)) });
    const { user } = await open(
      <>
        <Writer />
        <Writer path="/categories" />
      </>,
      ''
    );
    await press(user, '/categories 저장');
    await press(user, '/todos 저장');
    await card(TITLE.login);
    await press(user, '취소');
    await card(CHANGE.title);
    await act(async () => answer(EXPIRED()));
    await card(TITLE.held);
    await press(user, '저장하지 않고 나가기');
    await card(TITLE.discard, 'alertdialog');
    expect(api.calls('POST /categories')).toHaveLength(1);
  });
});

describe('메모 자동 저장과 로그인 만료 (D-156·161, #542)', () => {
  const MEMO = { id: 7, title: '장보기', content: '우유', categoryId: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00' };
  const UNKNOWN_LOGIN = '저장 여부를 확인하지 못했어요. 같은 계정으로 다시 로그인하면 쓰던 내용을 이어서 쓸 수 있어요.';
  const PATCH = 'PATCH /memos/:id';
  /** first: 로그인 전 첫 저장의 답. 그 뒤로는 만료(401), 다시 로그인하면 저장된다 */
  const openMemo = async (first: () => MockResponse) => {
    let isFirst = true;
    const server = expiredServer({
      [PATCH]: (req) => {
        if (isFirst) {
          isFirst = false;
          return first();
        }
        return server.as.signedIn ? json(200, { ...MEMO, ...(req.body as object) }) : EXPIRED();
      },
    });
    const view = await open(
      <>
        <Writer />
        <MemoInlineEditor memo={MEMO as never} onSaved={vi.fn()} onDeleted={vi.fn()} />
      </>,
      ''
    );
    const content = screen.getByLabelText<HTMLTextAreaElement>('메모 내용');
    await view.user.type(content, ' 계란');
    return { ...server, ...view, content };
  };
  const cut = (): MockResponse => {
    throw new TypeError('Failed to fetch');
  };
  const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  /** 자동 저장 응답이 끊김 → 칸을 벗어나며 다시 보낸 저장이 401 → 주 이동(조회) */
  const openByLostMemo = async () => {
    const view = await openMemo(cut);
    await screen.findByText('저장 못 했어요', undefined, { timeout: 3000 });
    act(() => view.content.blur());
    act(() => void apiClient.get('/todos').catch(() => undefined));
    await card(TITLE.login);
    await waitFor(() => expect(view.api.calls(PATCH)).toHaveLength(2));
    return view;
  };

  it('앞선 저장 결과를 모르면 로그인·취소 안내 모두 확인하지 못했다고 한다', async () => {
    const { user } = await openByLostMemo();
    expect(await card(TITLE.login)).toHaveAccessibleDescription(UNKNOWN_LOGIN);
    await press(user, '취소');
    expect(await card(TITLE.held)).toHaveAccessibleDescription(/^저장 여부를 확인하지 못했어요\./);
    await press(user, '다시 로그인');
    expect(await card(TITLE.login)).toHaveAccessibleDescription(UNKNOWN_LOGIN);
  });

  it('결과를 모르는 메모 저장은 취소하지 않고 로그인해도 저절로 보내지 않고, 더 쓰면 저장한다', async () => {
    const { api, user, content } = await openByLostMemo();
    await signIn(user);
    await waitFor(() => expectBack(content));
    await wait(1200);
    expect(api.calls(PATCH)).toHaveLength(2);
    expect(content).toHaveValue('우유 계란');
    await user.type(content, '!');
    await waitFor(() => expect(api.calls(PATCH)).toHaveLength(3), { timeout: 3000 });
    expect(api.calls(PATCH)[2].body).toEqual({ content: '우유 계란!' });
  });

  it('칸에 초점이 있는 채 가려져 저장이 줄을 서도, 결과를 모르면 로그인 뒤 보내지 않는다', async () => {
    const { api, user, content } = await openMemo(cut);
    await screen.findByText('저장 못 했어요', undefined, { timeout: 3000 });
    await user.type(content, '빵');
    await screen.findByRole('dialog', { name: TITLE.login }, { timeout: 3000 });
    expect(await card(TITLE.login)).toHaveAccessibleDescription(UNKNOWN_LOGIN);
    await signIn(user);
    await waitFor(() => expectBack(content));
    await wait(1200);
    expect(api.calls(PATCH)).toHaveLength(2);
    expect(content).toHaveValue('우유 계란빵');
  });

  it('앞선 저장이 분명하면 만료로 거절된 메모 저장을 한 번 이어서 보낸다', async () => {
    const { api, user, content } = await openMemo(EXPIRED);
    await screen.findByRole('dialog', { name: TITLE.login }, { timeout: 3000 });
    expect(await card(TITLE.login)).toHaveAccessibleDescription(/이어서 저장해요\.$/);
    await signIn(user);
    await waitFor(() => expectBack(content));
    await wait(1200);
    expect(api.calls(PATCH).map((call) => call.body)).toEqual([{ content: '우유 계란' }, { content: '우유 계란' }]);
  });

  it('취소하고 돌아오면 커서가 쓰던 자리에 있고, 더 쓴 글까지 통째로 자동 저장한다', async () => {
    const { api, user, content } = await openMemo(EXPIRED);
    await screen.findByRole('dialog', { name: TITLE.login }, { timeout: 3000 });
    await user.keyboard('{Escape}');
    await card(TITLE.held);
    await press(user, '다시 로그인');
    await signIn(user);
    await waitFor(() => expectBack(content));
    expect(content).toHaveFocus();
    expect([content.selectionStart, content.selectionEnd]).toEqual([5, 5]);
    await wait(1200);
    expect(api.calls(PATCH)).toHaveLength(1);
    await user.keyboard('!');
    expect(content).toHaveValue('우유 계란!');
    await waitFor(() => expect(api.calls(PATCH)).toHaveLength(2), { timeout: 3000 });
    expect(api.calls(PATCH)[1].body).toEqual({ content: '우유 계란!' });
  });

  it('체크만 다시 바꾸다 만료돼도 앞선 결과를 모르면 로그인 안내부터 알리고 저절로 보내지 않는다', async () => {
    let isFirst = true;
    const { api } = expiredServer({
      'POST /todos': () => {
        if (!isFirst) return EXPIRED();
        isFirst = false;
        return cut();
      },
    });
    const { user, field } = await open(<Writer />, '');
    await press(user, '/todos 저장');
    await screen.findByText('/todos 저장 실패');
    await press(user, '/todos 저장');
    expect(await card(TITLE.login)).toHaveAccessibleDescription('저장 여부를 확인하지 못했어요. 다시 로그인한 뒤 바뀌었는지 확인해 주세요.');
    await signIn(user);
    await waitFor(() => expectBack(field));
    await wait(50);
    expect(api.calls('POST /todos')).toHaveLength(2);
  });
});

describe('로그인 처리 중에 취소하고 다시 로그인할 때 (D-156, #542)', () => {
  const WAITING = '앞서 보낸 로그인을 마치는 중이에요. 잠시만 기다려 주세요.';
  /** 로그인 응답을 손으로 하나씩 준다 */
  const slowLogin = async () => {
    const answers: ((value: MockResponse) => void)[] = [];
    const server = expiredServer({ 'POST /auth/login': () => new Promise((resolve) => answers.push(resolve)) });
    const view = await openBySave();
    const answer = (index: number, value: MockResponse) =>
      act(async () => {
        if (value.status === 200) Object.assign(server.as, { signedIn: true, me: value.body });
        answers[index](value);
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    const logins = () => server.api.calls('POST /auth/login').length;
    return { ...server, ...view, answer, logins };
  };
  const loginButton = () => screen.getByRole('button', { name: '로그인' });
  /** A로 로그인을 보내고 취소 */
  const cancelSlow = async () => {
    const view = await slowLogin();
    await signIn(view.user);
    await press(view.user, '취소');
    await card(TITLE.held);
    return view;
  };

  it('취소한 로그인이 늦게 성공해도 가림을 풀거나 저장을 이어 보내지 않고, 직접 다시 로그인하면 돌아온다', async () => {
    const { api, user, field, answer } = await cancelSlow();
    await answer(0, json(200, ME));
    await card(TITLE.held);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
    await press(user, '다시 로그인');
    await signIn(user);
    await answer(1, json(200, ME));
    await waitFor(() => expectBack(field));
    expect(field).toHaveValue('오늘 할 일');
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('앞 로그인이 끝나기 전에는 새 로그인을 보내지 않고 기다리라고 알리며, 끝나면 보낼 수 있다', async () => {
    const { user, field, answer, logins } = await cancelSlow();
    await press(user, '다시 로그인');
    await card(TITLE.login);
    expect(screen.getByRole('status')).toHaveTextContent(WAITING);
    expect(loginButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: '구글로 계속하기' })).toBeDisabled();
    await user.clear(screen.getByLabelText('이메일'));
    await user.type(screen.getByLabelText('이메일'), OTHER.email);
    await user.type(screen.getByLabelText('비밀번호'), 'password-1234567{Enter}');
    fireEvent.submit(screen.getByLabelText('비밀번호').closest('form') as HTMLFormElement);
    expect(logins()).toBe(1);

    await answer(0, json(200, ME));
    await card(TITLE.login);
    expectCovered(field);
    expect(screen.getByLabelText('이메일')).toHaveValue(OTHER.email);
    expect(screen.queryByText(WAITING)).not.toBeInTheDocument();
    await press(user, '로그인');
    expect(logins()).toBe(2);
    await answer(1, json(200, OTHER));
    await card(TITLE.other);
    expectCovered(field);
  });

  it('취소한 로그인이 늦게 실패하면 새 카드에 그 오류를 보이지 않고 다시 로그인할 수 있다', async () => {
    const { user, field, answer } = await cancelSlow();
    await press(user, '다시 로그인');
    await answer(0, problem(401, 'UNAUTHENTICATED', '이메일 또는 비밀번호가 맞지 않아요'));
    await card(TITLE.login);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loginButton()).toBeEnabled();
    await signIn(user);
    await answer(1, json(200, ME));
    await waitFor(() => expectBack(field));
  });

  it('로그인은 됐지만 CSRF를 새로 받는 동안 취소하면 가린 채로 남고 저장을 보내지 않는다', async () => {
    let isSlow = false;
    let finish: (value: MockResponse) => void = () => undefined;
    const { api } = expiredServer({
      'GET /auth/csrf': () => (isSlow ? new Promise<MockResponse>((resolve) => (finish = resolve)) : json(204)),
    });
    const { user, field } = await openBySave();
    isSlow = true;
    await signIn(user);
    await press(user, '취소');
    await card(TITLE.held);
    await press(user, '다시 로그인');
    expect(loginButton()).toBeDisabled();
    isSlow = false;
    await act(async () => {
      finish(json(204));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await card(TITLE.login);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
    expect(loginButton()).toBeEnabled();
    await signIn(user);
    await waitFor(() => expectBack(field));
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('원래 계정으로 다시 로그인하다 취소하면 늦게 성공해도 계정 선택 화면에 남는다', async () => {
    const { api, user, field, answer } = await slowLogin();
    await signIn(user, OTHER.email);
    await answer(0, json(200, OTHER));
    await card(TITLE.other);
    await press(user, '원래 계정으로 다시 로그인');
    await signIn(user, ME.email);
    await press(user, '취소');
    await answer(1, json(200, ME));
    await card(TITLE.other);
    expectCovered(field);
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('로그인을 연달아 보내도 요청은 한 번, 저장도 한 번만 이어 보낸다', async () => {
    const { api, user, answer, logins } = await slowLogin();
    await user.type(screen.getByLabelText('비밀번호'), 'password-1234567');
    const form = screen.getByLabelText('비밀번호').closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await user.dblClick(loginButton());
    await waitFor(() => expect(logins()).toBe(1));
    await answer(0, json(200, ME));
    expect(await screen.findByText('/todos 저장됨')).toBeInTheDocument();
    expect(logins()).toBe(1);
    expect(api.calls('POST /todos')).toHaveLength(2);
  });
});
