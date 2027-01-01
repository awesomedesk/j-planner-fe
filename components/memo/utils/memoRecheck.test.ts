import { describe, expect, it } from 'vitest';

import type { Memo } from '@/types/api';
import { TRAVEL } from '@/test/memoFixtures';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';

import { removeEmptiedMemo } from './memoRecheck';

const notFound = () => problem(404, 'NOT_FOUND', '찾을 수 없어요.');
const serverError = () => problem(500, 'INTERNAL_ERROR', '서버 오류');
const server = (now: Memo | null, remove: () => MockResponse = () => json(204)) => {
  const api = mockApi({ 'GET /memos/:id': () => (now ? json(200, now) : notFound()), 'DELETE /memos/:id': remove });
  return { deletes: () => api.calls('DELETE /memos/:id').map((call) => call.path) };
};
const stillEmpty = () => true;

describe('모두 비운 메모를 지우기 직전에 다시 읽어 비교 (US-25, D-166)', () => {
  it('마지막으로 본 글과 같으면 지운다 (수정 시각만 달라도)', async () => {
    const { deletes } = server({ ...TRAVEL, updatedAt: '2026-12-31T00:00:00' });
    expect(await removeEmptiedMemo(TRAVEL, stillEmpty)).toEqual({ type: 'deleted' });
    expect(deletes()).toEqual(['/memos/2']);
  });

  it.each([
    ['제목', { title: '다른 제목' }],
    ['내용', { content: '다른 내용' }],
    ['제목을 지움', { title: null }],
  ])('다른 곳에서 바뀌었으면(%s) 지우지 않고 최신 메모를 돌려준다', async (_, change) => {
    const latest = { ...TRAVEL, ...change };
    const { deletes } = server(latest);
    expect(await removeEmptiedMemo(TRAVEL, stillEmpty)).toEqual({ type: 'changed', memo: latest });
    expect(deletes()).toEqual([]);
  });

  it('이미 지워졌으면 지운 것으로 본다 (다시 읽기 전·읽은 직후)', async () => {
    const before = server(null);
    expect(await removeEmptiedMemo(TRAVEL, stillEmpty)).toEqual({ type: 'deleted' });
    expect(before.deletes()).toEqual([]);
    server(TRAVEL, notFound);
    expect(await removeEmptiedMemo(TRAVEL, stillEmpty)).toEqual({ type: 'deleted' });
  });

  it('확인하는 사이 다시 입력했으면 바뀌었든 아니든 지우지 않고 입력한 글을 둔다', async () => {
    for (const now of [TRAVEL, { ...TRAVEL, title: '다른 제목' }]) {
      const { deletes } = server(now);
      expect(await removeEmptiedMemo(TRAVEL, () => false)).toEqual({ type: 'typed' });
      expect(deletes()).toEqual([]);
    }
  });

  it('다시 읽기나 삭제에 실패하면 그대로 알리고, 못 읽었으면 지우지 않는다', async () => {
    const api = mockApi({ 'GET /memos/:id': serverError, 'DELETE /memos/:id': () => json(204) });
    await expect(removeEmptiedMemo(TRAVEL, stillEmpty)).rejects.toMatchObject({ status: 500 });
    expect(api.calls('DELETE /memos/:id')).toHaveLength(0);
    server(TRAVEL, serverError);
    await expect(removeEmptiedMemo(TRAVEL, stillEmpty)).rejects.toMatchObject({ status: 500 });
  });
});
