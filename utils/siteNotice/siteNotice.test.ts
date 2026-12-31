import { afterEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi } from '@/test/mockApi';
import { NOTICE_FILE } from '@/test/siteNotice';

import { BODY_MAX, FILE_MAX, isPosted, loadNoticeFile, NOTICE_TIMEOUT_MS, NOTICE_URL, parseNotice, TITLE_MAX } from './siteNotice';

const text = (over: object = {}) => JSON.stringify({ ...NOTICE_FILE, ...over });

afterEach(() => vi.useRealTimers());

describe('공지 파일 읽기 (D-142, #510)', () => {
  it('제목·본문·게시 시각을 읽는다. 본문의 줄바꿈과 글자는 그대로', () => {
    expect(parseNotice(text())).toMatchObject({
      title: NOTICE_FILE.title,
      body: NOTICE_FILE.body,
      startsAt: Date.parse('2027-01-04T00:00:00Z'),
      endsAt: Date.parse('2027-01-10T00:00:00Z'),
    });
  });

  it('게시 종료는 없어도 된다 (없음·null)', () => {
    expect(parseNotice(text({ endsAt: undefined }))?.endsAt).toBeNull();
    expect(parseNotice(text({ endsAt: null }))?.endsAt).toBeNull();
  });

  it('제목 줄바꿈은 한 칸으로, 파일 맨 앞 BOM은 무시', () => {
    expect(parseNotice(`\uFEFF${text({ title: '  앞\n뒤 ' })}`)?.title).toBe('앞 뒤');
  });

  it.each([
    ['JSON이 아님', '<!doctype html>'],
    ['빈 파일', ''],
    ['목록', '[]'],
    ['null', 'null'],
    ['제목 없음', text({ title: undefined })],
    ['빈 제목', text({ title: '  ' })],
    ['제목이 글자가 아님', text({ title: { a: 1 } })],
    ['본문 없음', text({ body: undefined })],
    ['빈 본문', text({ body: '\n' })],
    ['긴 제목', text({ title: '가'.repeat(TITLE_MAX + 1) })],
    ['긴 본문', text({ body: '가'.repeat(BODY_MAX + 1) })],
    ['큰 파일', text({ extra: 'a'.repeat(FILE_MAX) })],
    ['시작 없음', text({ startsAt: undefined })],
    ['시간대 없는 시작', text({ startsAt: '2027-01-04T09:00:00' })],
    ['없는 시각', text({ startsAt: '2027-13-04T09:00:00Z' })],
    ['틀린 종료', text({ endsAt: '내일' })],
    ['종료가 시작보다 앞', text({ endsAt: '2027-01-01T09:00:00+09:00' })],
  ])('형식이 틀리면 읽지 않는다: %s', (_, value) => {
    expect(parseNotice(value)).toBeNull();
  });

  it('길이 한도까지는 읽는다', () => {
    expect(parseNotice(text({ title: '가'.repeat(TITLE_MAX), body: '가'.repeat(BODY_MAX) }))).not.toBeNull();
  });

  it('식별값은 제목이나 본문이 바뀌면 달라지고, 게시 시각만 바뀌면 같다. 문구는 담기지 않는다', () => {
    const id = (over: object = {}) => parseNotice(text(over))!.id;
    expect(id()).toBe(id({ startsAt: '2027-01-05T09:00:00+09:00' }));
    expect(id({ title: '다른 제목' })).not.toBe(id());
    expect(id({ body: '다른 본문' })).not.toBe(id());
    expect(id({ title: 'ab', body: 'c' })).not.toBe(id({ title: 'a', body: 'bc' }));
    expect(id()).toMatch(/^[0-9a-z]+$/);
  });

  it('게시 시작부터 종료 직전까지만 게시 중', () => {
    const notice = parseNotice(text())!;
    expect(isPosted(notice, notice.startsAt - 1)).toBe(false);
    expect(isPosted(notice, notice.startsAt)).toBe(true);
    expect(isPosted(notice, notice.endsAt! - 1)).toBe(true);
    expect(isPosted(notice, notice.endsAt!)).toBe(false);
    expect(isPosted({ ...notice, endsAt: null }, notice.startsAt + 1e12)).toBe(true);
  });
});

describe('공지 파일 받기 (D-142, #510)', () => {
  it('같은 주소의 /notice.json을 쿠키 없이, 저장해 둔 것 말고 새로 받는다', async () => {
    const api = mockApi({ 'GET /notice.json': () => json(200, NOTICE_FILE) });
    expect((await loadNoticeFile())?.title).toBe(NOTICE_FILE.title);
    expect(NOTICE_URL).toBe('/notice.json');
    expect(api.fetch.mock.calls[0][1]).toMatchObject({ cache: 'no-store', credentials: 'omit' });
  });

  it('파일이 없으면(404) 공지 없음', async () => {
    mockApi({ 'GET /notice.json': () => json(404) });
    await expect(loadNoticeFile()).resolves.toBeNull();
  });

  it('형식이 틀리거나 서버 오류면 실패', async () => {
    mockApi({ 'GET /notice.json': () => json(200, { title: 1 }) });
    await expect(loadNoticeFile()).rejects.toThrow();
    mockApi({ 'GET /notice.json': () => json(502) });
    await expect(loadNoticeFile()).rejects.toThrow();
  });

  it('늦으면 기다리지 않고 멈춘다', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('stopped')))))
    );
    const result = expect(loadNoticeFile()).rejects.toThrow('stopped');
    await vi.advanceTimersByTimeAsync(NOTICE_TIMEOUT_MS);
    await result;
  });
});
