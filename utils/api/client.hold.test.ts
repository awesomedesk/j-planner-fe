import { afterEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';

import { apiClient, forgetUnknownWrites, hasUnknownWrite, holdRequests, releaseRequests, setUnauthenticatedHandler } from './index';

afterEach(() => {
  releaseRequests();
  setUnauthenticatedHandler(null);
  forgetUnknownWrites();
});
const EXPIRED = () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요');
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('로그인을 다시 확인하는 동안 요청 잠그기 (US-34, D-156·158, #542)', () => {
  it('새 쓰기는 보내지 않고 실패, 조회는 풀린 뒤에 보낸다. 로그인 관련 요청은 그대로', async () => {
    const api = mockApi({
      'GET /todos': () => json(200, []),
      'POST /todos': () => json(201, {}),
      'GET /me': () => json(200, {}),
      'GET /auth/csrf': () => json(204),
      'POST /auth/login': () => json(200, {}),
    });
    holdRequests();
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ status: 401 });
    const reading = apiClient.get('/todos');
    await apiClient.get('/me');
    await apiClient.post('/auth/login', {});
    await tick();
    expect(api.calls('GET /todos')).toHaveLength(0);
    releaseRequests();
    await expect(reading).resolves.toEqual([]);
    expect(api.calls('POST /todos')).toHaveLength(0);
  });

  it('CSRF를 새로 받는 사이 잠기면 그 저장을 다시 보내지 않는다', async () => {
    const api = mockApi({
      'POST /todos': () => problem(403, 'CSRF_INVALID', '다시'),
      'GET /auth/csrf': () => {
        if (api.calls('POST /todos').length > 0) holdRequests();
        return json(204);
      },
    });
    await expect(apiClient.post('/todos', {})).rejects.toMatchObject({ status: 401 });
    expect(api.calls('POST /todos')).toHaveLength(1);
  });

  it('다시 로그인하기 전에 보낸 요청이 늦게 401이면: 조회는 묻지 않고 한 번 다시, 쓰기는 다시 보내지 않는다', async () => {
    const answers: ((value: MockResponse) => void)[] = [];
    let late = true;
    const reply = () => (late ? new Promise<MockResponse>((resolve) => answers.push(resolve)) : json(200, ['새 값']));
    const api = mockApi({ 'GET /todos': reply, 'POST /todos': reply, 'GET /auth/csrf': () => json(204) });
    const handler = vi.fn(async () => false);
    setUnauthenticatedHandler(handler);
    const reading = apiClient.get('/todos');
    const writing = apiClient.post('/todos', {});
    writing.catch(() => undefined);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    holdRequests();
    releaseRequests();
    late = false;
    answers.forEach((answer) => answer(EXPIRED()));
    await expect(reading).resolves.toEqual(['새 값']);
    await expect(writing).rejects.toMatchObject({ status: 401 });
    expect(handler).not.toHaveBeenCalled();
    expect(api.calls('POST /todos')).toHaveLength(1);
  });
});

describe('결과를 모르는 저장 기억 (D-156, #542)', () => {
  it('응답이 없거나 502·504면 모르는 저장, 같은 곳이 확실한 답을 받으면 지운다. 조회와 로그인은 세지 않는다', async () => {
    let answer: () => MockResponse = () => {
      throw new TypeError('Failed to fetch');
    };
    mockApi({ 'POST /todos': () => answer(), 'GET /todos': () => answer(), 'POST /auth/login': () => answer(), 'GET /auth/csrf': () => json(204) });
    await apiClient.get('/todos').catch(() => undefined);
    await apiClient.post('/auth/login', {}).catch(() => undefined);
    expect(hasUnknownWrite()).toBe(false);
    await apiClient.post('/todos', {}).catch(() => undefined);
    expect(hasUnknownWrite()).toBe(true);
    answer = () => problem(400, 'VALIDATION_FAILED', '거절');
    await apiClient.post('/todos', {}).catch(() => undefined);
    expect(hasUnknownWrite()).toBe(false);
    answer = () => ({ status: 502, body: '', contentType: 'text/html' });
    await apiClient.post('/todos', {}).catch(() => undefined);
    expect(hasUnknownWrite()).toBe(true);
    forgetUnknownWrites();
    expect(hasUnknownWrite()).toBe(false);
  });

  it('거절(401·403)은 같은 곳의 앞선 쓰기가 처리됐는지 알려 주지 않으므로 결과 모름을 지우지 않는다 (D-161)', async () => {
    let answer: () => MockResponse = () => ({ status: 504, body: '', contentType: 'text/html' });
    mockApi({ 'PATCH /memos/:id': () => answer(), 'GET /auth/csrf': () => json(204) });
    const handler = vi.fn(async () => false);
    setUnauthenticatedHandler(handler);
    const save = () => apiClient.patch('/memos/7', {}).catch(() => undefined);
    await save();
    for (const reply of [EXPIRED, () => problem(403, 'CSRF_INVALID', '다시')]) {
      answer = reply;
      await save();
      expect(hasUnknownWrite()).toBe(true);
    }
    expect(handler).toHaveBeenCalledWith({ method: 'PATCH', path: '/memos/7', wasUnknown: true });
    answer = () => json(200, {});
    await save();
    expect(hasUnknownWrite()).toBe(false);
  });
});
