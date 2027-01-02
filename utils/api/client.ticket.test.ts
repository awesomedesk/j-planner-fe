import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeTicket, TEST_TICKET, TICKET_HEADER } from '@/test/accountTicket';
import { setCsrfCookie } from '@/test/csrfCookie';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';

import { forgetAccountTicket, keepFirstAccountTicket } from './accountTicket';
import { apiClient, authApi, forgetUnknownWrites, hasUnknownWrite, holdRequests, releaseRequests, setAccountMismatchHandler, setUnauthenticatedHandler } from './index';

const A = fakeTicket('A');
const B = fakeTicket('B');
const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const CHANGED = () => problem(409, 'ACCOUNT_CHANGED', '계정이 달라요');
const OUTDATED = () => problem(428, 'CLIENT_UPDATE_REQUIRED', '예전 화면이에요');

afterEach(() => {
  releaseRequests();
  setUnauthenticatedHandler(null);
  setAccountMismatchHandler(null);
  forgetUnknownWrites();
});

describe('확인표 보내기 (US-44, D-171, 08 13-9, #558)', () => {
  it('앱을 열 때 GET /me에서 처음 받은 값을 끝까지 쓰고, 나중에 받은 값으로 바꾸지 않는다', async () => {
    forgetAccountTicket();
    let next = A;
    const api = mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': () => json(200, { ...ME, accountTicket: next }),
      'GET /todos': () => json(200, []),
    });
    expect(await authApi.openSession()).toEqual({ me: ME, canCheckAccount: true });
    next = B;
    expect(await authApi.me()).toEqual(ME); // 확인표는 돌려주지 않는다
    await authApi.openSession();
    await apiClient.get('/todos');
    expect(api.calls('GET /todos')[0].headers[TICKET_HEADER]).toBe(A);
  });

  it.each([
    ['GET', '/schedules'],
    ['POST', '/todos'],
    ['PATCH', '/settings'],
    ['PATCH', '/me'],
    ['GET', '/me/sessions'],
    ['DELETE', '/me/sessions'],
    ['POST', '/me/reauth'],
    ['POST', '/me/google/start'],
  ] as const)('%s %s에는 붙인다', async (method, path) => {
    const api = mockApi({ [`${method} ${path}`]: () => json(204) });
    await { GET: () => apiClient.get(path), POST: () => apiClient.post(path, {}), PATCH: () => apiClient.patch(path, {}), DELETE: () => apiClient.delete(path) }[method]();
    expect(api.all().at(-1)?.headers[TICKET_HEADER]).toBe(TEST_TICKET);
  });

  it.each([
    ['GET', '/health'],
    ['GET', '/auth/google/signup'],
    ['POST', '/auth/login'],
    ['POST', '/auth/logout'],
    ['GET', '/me'],
    ['POST', '/me/email/verify'],
  ] as const)('%s %s은 예외라 붙이지 않고, 확인표가 없어도 보낸다', async (method, path) => {
    const api = mockApi({ [`${method} ${path}`]: () => json(200, {}) });
    const send = () => (method === 'GET' ? apiClient.get(path) : apiClient.post(path, {}));
    await send();
    forgetAccountTicket();
    await send();
    expect(api.calls(`${method} ${path}`).map((r) => r.headers[TICKET_HEADER])).toEqual([undefined, undefined]);
  });

  it('주소와 본문에는 넣지 않는다', async () => {
    const api = mockApi({ 'POST /todos': () => json(201, {}) });
    await apiClient.post('/todos', { title: '장보기' });
    expect(String(api.fetch.mock.calls[0][0])).not.toContain(TEST_TICKET);
    expect(api.calls('POST /todos')[0].body).toEqual({ title: '장보기' });
  });

  it('확인표가 없으면 회원 자료를 읽거나 저장하는 요청을 보내지 않는다 (D-158)', async () => {
    forgetAccountTicket();
    const api = mockApi({});
    const message = '계정을 확인할 수 없어 작업을 멈췄어요. 잠시 후 다시 시도해 주세요.';
    await expect(apiClient.get('/todos')).rejects.toMatchObject({ code: 'CLIENT_UPDATE_REQUIRED', message });
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ code: 'CLIENT_UPDATE_REQUIRED', message });
    expect(api.all()).toHaveLength(0);
  });

  it.each([[undefined], [null], [''], ['짧은 값'], [`${'A'.repeat(63)}\n`]])('약속한 모양이 아니면(%j) 받지 않은 것으로 본다', (value) => {
    forgetAccountTicket();
    expect(keepFirstAccountTicket(value)).toBe(false);
  });
});

describe('다시 보낼 때도 처음 확인표 (08 13-9, #558)', () => {
  it('403 CSRF_INVALID → 401 → 다시 로그인으로 이어져도 모두 처음 값이다', async () => {
    setCsrfCookie('c');
    const replies = [problem(403, 'CSRF_INVALID', '다시'), problem(401, 'UNAUTHENTICATED', '로그인이 필요해요'), json(201, { id: 1 })];
    const api = mockApi({
      'POST /todos': () => replies.shift()!,
      'GET /auth/csrf': () => json(204),
      'GET /me': () => json(200, { ...ME, accountTicket: B }),
    });
    setUnauthenticatedHandler(async () => {
      await authApi.me();
      return true;
    });
    await expect(apiClient.post('/todos', {})).resolves.toEqual({ id: 1 });
    expect(api.calls('POST /todos').map((r) => r.headers[TICKET_HEADER])).toEqual([TEST_TICKET, TEST_TICKET, TEST_TICKET]);
  });
});

describe('409 ACCOUNT_CHANGED·428 CLIENT_UPDATE_REQUIRED는 다시 보내지 않는다 (08 13-9, #558)', () => {
  it.each([
    ['409', CHANGED, 'changed'],
    ['428', OUTDATED, 'outdated'],
  ] as const)('%s: 조회도 저장도 한 번만 보내고 담당에게 알린다', async (_, reply, kind) => {
    const api = mockApi({ 'GET /todos': reply, 'POST /todos': reply });
    const onMismatch = vi.fn();
    const onExpired = vi.fn(async () => true);
    setAccountMismatchHandler(onMismatch);
    setUnauthenticatedHandler(onExpired);
    await expect(apiClient.get('/todos')).rejects.toMatchObject({ status: reply().status });
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ status: reply().status });
    expect(api.all()).toHaveLength(2);
    expect(onMismatch.mock.calls.map(([mismatch]) => mismatch)).toEqual([
      { kind, method: 'GET', path: '/todos', isLate: false },
      { kind, method: 'POST', path: '/todos', isLate: false },
    ]);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('403 → 401 → 409로 이어지면 거기서 멈춘다', async () => {
    const replies = [problem(403, 'CSRF_INVALID', '다시'), problem(401, 'UNAUTHENTICATED', '로그인이 필요해요'), CHANGED()];
    const api = mockApi({ 'POST /todos': () => replies.shift()!, 'GET /auth/csrf': () => json(204) });
    const onMismatch = vi.fn();
    setAccountMismatchHandler(onMismatch);
    setUnauthenticatedHandler(async () => true);
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' });
    expect(api.calls('POST /todos')).toHaveLength(3);
    expect(onMismatch).toHaveBeenCalledTimes(1);
  });

  it('다른 409(이름 중복 등)는 지금처럼 그 화면이 처리한다', async () => {
    mockApi({ 'POST /categories': () => problem(409, 'CATEGORY_NAME_DUPLICATED', '중복') });
    const onMismatch = vi.fn();
    setAccountMismatchHandler(onMismatch);
    await expect(apiClient.post('/categories', {})).rejects.toMatchObject({ code: 'CATEGORY_NAME_DUPLICATED' });
    expect(onMismatch).not.toHaveBeenCalled();
  });

  it('잠갔다 푼 뒤에 온 답은 늦은 답이라고 알린다', async () => {
    let answer: (value: MockResponse) => void = () => undefined;
    const api = mockApi({ 'GET /todos': () => new Promise((resolve) => (answer = resolve)) });
    const onMismatch = vi.fn();
    setAccountMismatchHandler(onMismatch);
    const reading = apiClient.get('/todos');
    reading.catch(() => undefined);
    await vi.waitFor(() => expect(api.calls('GET /todos')).toHaveLength(1));
    holdRequests();
    releaseRequests();
    answer(CHANGED());
    await expect(reading).rejects.toMatchObject({ status: 409 });
    expect(onMismatch).toHaveBeenCalledWith({ kind: 'changed', method: 'GET', path: '/todos', isLate: true });
  });

  it('앞선 저장 결과를 모르던 것은 이 거절로 지워지지 않는다 (D-161)', async () => {
    let reply = (): MockResponse => ({ status: 504, body: '', contentType: 'text/html' });
    mockApi({ 'POST /todos': () => reply() });
    for (const next of [reply, CHANGED, OUTDATED]) {
      reply = next;
      await apiClient.post('/todos', {}).catch(() => undefined);
      expect(hasUnknownWrite()).toBe(true);
    }
  });
});

describe('전용 확인 GET /me/account-check (08 13-9, #558)', () => {
  it.each([
    ['204만 같은 회원', () => json(204), 'same'],
    ['200은 아님', () => json(200, {}), 'failed'],
    ['409', CHANGED, 'changed'],
    ['428', OUTDATED, 'outdated'],
    ['401', () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요'), 'signedOut'],
    ['404 기능이 없는 서버', () => problem(404, 'NOT_FOUND', '없어요'), 'unsupported'],
    ['429', () => problem(429, 'TOO_MANY_REQUESTS', '잠시 후'), 'failed'],
    ['503', () => problem(503, 'INTERNAL_ERROR', '점검'), 'failed'],
    [
      '연결 끊김',
      (): MockResponse => {
        throw new TypeError('Failed to fetch');
      },
      'failed',
    ],
  ])('%s → 잠긴 동안에도 묻고, 답만 돌려주며 다른 처리를 부르지 않는다', async (_, reply, answer) => {
    const api = mockApi({ 'GET /me/account-check': reply });
    const other = vi.fn();
    setAccountMismatchHandler(other);
    setUnauthenticatedHandler(other);
    holdRequests();
    expect(await authApi.checkAccount()).toBe(answer);
    expect(api.calls('GET /me/account-check').map((r) => r.headers[TICKET_HEADER])).toEqual([TEST_TICKET]);
    expect(other).not.toHaveBeenCalled();
  });

  it('확인표가 없으면 묻지 않고 지원하지 않는 것으로 본다', async () => {
    forgetAccountTicket();
    const api = mockApi({});
    expect(await authApi.checkAccount()).toBe('unsupported');
    expect(api.all()).toHaveLength(0);
  });
});
