import { describe, expect, it } from 'vitest';

import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';

import { deleteDiaryChecked, saveDiaryChecked } from './diaryRecheck';

const DATE = '2026-11-12';
const PATH = `/diaries/${DATE}`;
const OPENED = '처음 글';
const MINE = '내가 고친 글';
const OTHER = '다른 창에서 고친 글';

const diary = (content: string) => ({ date: DATE, content, updatedAt: '2026-11-12T22:00:00' });
const notFound = () => problem(404, 'NOT_FOUND', '찾을 수 없어요.');

/** 일기 하나를 가진 서버. 다른 창은 `text`를 바로 바꾼다 */
const server = (initial: string | null, routes: Record<string, () => MockResponse> = {}) => {
  const state = { text: initial };
  const api = mockApi({
    [`GET ${PATH}`]: () => (state.text === null ? notFound() : json(200, diary(state.text))),
    [`PUT ${PATH}`]: (req) => {
      state.text = (req.body as { content: string }).content;
      return json(200, diary(state.text));
    },
    [`DELETE ${PATH}`]: () => {
      if (state.text === null) return notFound();
      state.text = null;
      return json(204);
    },
    ...routes,
  });
  const count = (method: string) => api.calls(`${method} ${PATH}`).length;
  return { state, count };
};

describe('일기를 저장하기 직전에 다시 읽어 비교 (US-24, D-166)', () => {
  it('열 때와 같으면 한 번 읽고 한 번 저장한다', async () => {
    const { state, count } = server(OPENED);
    expect(await saveDiaryChecked(DATE, { mine: MINE, base: OPENED })).toEqual({ type: 'saved', diary: diary(MINE) });
    expect(state.text).toBe(MINE);
    expect([count('GET'), count('PUT')]).toEqual([1, 1]);
  });

  it('열 때도 지금도 안 쓴 날이면 새로 저장한다', async () => {
    const { state } = server(null);
    expect((await saveDiaryChecked(DATE, { mine: MINE, base: null })).type).toBe('saved');
    expect(state.text).toBe(MINE);
  });

  it.each([
    ['고쳤으면', OPENED, OTHER, 'changed'],
    ['지웠으면', OPENED, null, 'deleted'],
    ['새로 썼으면', null, OTHER, 'written'],
    ['줄바꿈 하나만 달라도', OPENED, `${OPENED}\n`, 'changed'],
  ])('다른 창에서 %s 저장하지 않고 묻는다', async (_, base, now, reason) => {
    const { state, count } = server(now);
    const result = await saveDiaryChecked(DATE, { mine: MINE, base });
    expect(result).toEqual({ type: 'ask', reason, saved: now === null ? null : diary(now) });
    expect(state.text).toBe(now);
    expect(count('PUT')).toBe(0);
  });

  it.each([
    ['고친 글', OPENED],
    ['새로 쓴 글', null],
  ])('다른 창에서 %s이 내 글과 같으면 묻지 않고 저장된 것으로 본다', async (_, base) => {
    const { count } = server(MINE);
    expect(await saveDiaryChecked(DATE, { mine: MINE, base })).toEqual({ type: 'saved', diary: diary(MINE) });
    expect(count('PUT')).toBe(0);
  });

  it.each([
    ['서버 오류', () => problem(500, 'INTERNAL_ERROR', '서버 오류')],
    ['로그인 만료', () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요')],
    [
      '연결 끊김',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])('다시 읽기 실패(%s): 저장하지 않는다', async (_, fail) => {
    const { state, count } = server(OPENED, { [`GET ${PATH}`]: fail });
    expect(await saveDiaryChecked(DATE, { mine: MINE, base: OPENED })).toEqual({ type: 'checkFailed' });
    expect(state.text).toBe(OPENED);
    expect(count('PUT')).toBe(0);
  });

  it('읽은 뒤 보내기 직전에 알려 주고, 그만두라고 하면 보내지 않는다', async () => {
    const { count } = server(OPENED);
    const beforeWrite = () => false;
    expect(await saveDiaryChecked(DATE, { mine: MINE, base: OPENED, beforeWrite })).toEqual({ type: 'cancelled' });
    expect(await deleteDiaryChecked(DATE, { mine: MINE, base: OPENED, beforeWrite })).toEqual({ type: 'cancelled' });
    expect([count('PUT'), count('DELETE')]).toEqual([0, 0]);
  });

  it('저장 요청의 실패는 그대로 알린다', async () => {
    server(OPENED, { [`PUT ${PATH}`]: () => problem(413, 'PAYLOAD_TOO_LARGE', 'too large') });
    await expect(saveDiaryChecked(DATE, { mine: MINE, base: OPENED })).rejects.toMatchObject({ status: 413 });
  });

  describe("물은 뒤 '내 글로 저장'·'새로 저장': 방금 본 글과 비교한다", () => {
    it('그대로면 저장한다 (고친 글, 지워진 날)', async () => {
      const changed = server(OTHER);
      expect((await saveDiaryChecked(DATE, { mine: MINE, base: OTHER })).type).toBe('saved');
      expect(changed.state.text).toBe(MINE);
      const deleted = server(null);
      expect((await saveDiaryChecked(DATE, { mine: MINE, base: null })).type).toBe('saved');
      expect(deleted.state.text).toBe(MINE);
    });

    it('확인하는 사이 또 바뀌면 새 글로, 지워지면 지워졌다고, 다시 쓰이면 썼다고 다시 묻는다', async () => {
      const { state, count } = server(OTHER);
      const ask = async (base: string | null) => saveDiaryChecked(DATE, { mine: MINE, base });
      expect(await ask(OPENED)).toMatchObject({ type: 'ask', reason: 'changed', saved: { content: OTHER } });
      state.text = '또 고친 글';
      expect(await ask(OTHER)).toMatchObject({ type: 'ask', reason: 'changed', saved: { content: '또 고친 글' } });
      state.text = null;
      expect(await ask('또 고친 글')).toEqual({ type: 'ask', reason: 'deleted', saved: null });
      state.text = '다시 쓴 글';
      expect(await ask(null)).toMatchObject({ type: 'ask', reason: 'written', saved: { content: '다시 쓴 글' } });
      expect(count('PUT')).toBe(0);
    });
  });
});

describe('일기를 지우기 직전에 다시 읽어 비교 (US-24, D-166)', () => {
  it('열 때와 같으면 지운다. 고치던 글이 있어도 묻지 않는다', async () => {
    const { state, count } = server(OPENED);
    expect(await deleteDiaryChecked(DATE, { mine: MINE, base: OPENED })).toEqual({ type: 'deleted' });
    expect(state.text).toBeNull();
    expect([count('GET'), count('DELETE')]).toEqual([1, 1]);
  });

  it('다른 창에서 고쳤으면 지우지 않고 묻는다', async () => {
    const { state, count } = server(OTHER);
    expect(await deleteDiaryChecked(DATE, { mine: OPENED, base: OPENED })).toEqual({ type: 'ask', reason: 'changed', saved: diary(OTHER) });
    expect(state.text).toBe(OTHER);
    expect(count('DELETE')).toBe(0);
  });

  it('저장된 글이 지금 화면의 글과 같으면 이미 본 글이라 지운다', async () => {
    const { state } = server(MINE);
    expect((await deleteDiaryChecked(DATE, { mine: MINE, base: OPENED })).type).toBe('deleted');
    expect(state.text).toBeNull();
  });

  it('이미 지워졌으면 묻지 않고 지운 것으로 본다 (다시 읽기 전·읽은 직후)', async () => {
    const before = server(null);
    expect(await deleteDiaryChecked(DATE, { mine: OPENED, base: OPENED })).toEqual({ type: 'deleted' });
    expect(before.count('DELETE')).toBe(0);
    server(OPENED, { [`DELETE ${PATH}`]: notFound });
    expect(await deleteDiaryChecked(DATE, { mine: OPENED, base: OPENED })).toEqual({ type: 'deleted' });
  });

  it('다시 읽기에 실패하면 지우지 않고, 삭제 요청의 실패는 그대로 알린다', async () => {
    const unread = server(OPENED, { [`GET ${PATH}`]: () => problem(500, 'INTERNAL_ERROR', '서버 오류') });
    expect(await deleteDiaryChecked(DATE, { mine: OPENED, base: OPENED })).toEqual({ type: 'checkFailed' });
    expect(unread.count('DELETE')).toBe(0);
    server(OPENED, { [`DELETE ${PATH}`]: () => problem(500, 'INTERNAL_ERROR', '서버 오류') });
    await expect(deleteDiaryChecked(DATE, { mine: OPENED, base: OPENED })).rejects.toMatchObject({ status: 500 });
  });

  it("'그래도 지우기': 방금 본 글 그대로면 지우고, 또 바뀌었으면 다시 묻는다", async () => {
    const { state } = server('또 고친 글');
    expect(await deleteDiaryChecked(DATE, { mine: OPENED, base: OTHER })).toMatchObject({ type: 'ask', saved: { content: '또 고친 글' } });
    expect((await deleteDiaryChecked(DATE, { mine: OPENED, base: '또 고친 글' })).type).toBe('deleted');
    expect(state.text).toBeNull();
  });
});
