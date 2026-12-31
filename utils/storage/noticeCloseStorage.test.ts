import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HIDE_MS, isHidden, loadNoticeClose, NOTICE_CLOSE_KEY, saveNoticeClose } from './noticeCloseStorage';

beforeEach(() => localStorage.clear());

describe('공지 띠 닫은 기억 (D-142, #510)', () => {
  it('공지 식별값과 닫은 시각만 남긴다', () => {
    saveNoticeClose({ id: 'abc', at: 1000 });
    expect(JSON.parse(localStorage.getItem(NOTICE_CLOSE_KEY)!)).toEqual({ id: 'abc', at: 1000 });
    expect(localStorage).toHaveLength(1);
    expect(loadNoticeClose()).toEqual({ id: 'abc', at: 1000 });
  });

  it.each(['', 'x', 'null', '[]', '{"id":1,"at":1}', '{"id":"a","at":"1"}'])('알 수 없는 값은 없는 것으로: %s', (value) => {
    localStorage.setItem(NOTICE_CLOSE_KEY, value);
    expect(loadNoticeClose()).toBeNull();
  });

  it('저장소가 막혀 있어도 오류가 나지 않는다', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    expect(() => saveNoticeClose({ id: 'a', at: 1 })).not.toThrow();
    expect(loadNoticeClose()).toBeNull();
  });

  it('같은 공지만 24시간 동안 숨긴다', () => {
    const close = { id: 'a', at: 1_000_000 };
    expect(isHidden(close, 'a', close.at)).toBe(true);
    expect(isHidden(close, 'a', close.at + HIDE_MS - 1)).toBe(true);
    expect(isHidden(close, 'a', close.at + HIDE_MS)).toBe(false);
    expect(isHidden(close, 'b', close.at)).toBe(false);
    expect(isHidden(null, 'a', close.at)).toBe(false);
  });

  it('1분마다 읽는 시각이 조금 늦어도 숨고, 닫은 시각이 먼 앞날이면(시계가 틀렸던 것) 숨기지 않는다', () => {
    expect(isHidden({ id: 'a', at: 1_060_000 }, 'a', 1_000_000)).toBe(true);
    expect(isHidden({ id: 'a', at: 1_000_000 + HIDE_MS }, 'a', 1_000_000)).toBe(false);
  });
});
