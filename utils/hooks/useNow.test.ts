import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NOW_REFRESH_MS, useNow } from './useNow';

afterEach(() => vi.useRealTimers());

describe('지금 시각', () => {
  it('1분마다 새로 읽는다', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 8, 25, 23, 59));
    const { result } = renderHook(() => useNow());
    expect(result.current.getDate()).toBe(25);
    act(() => { vi.advanceTimersByTime(NOW_REFRESH_MS); });
    expect(result.current.getDate()).toBe(26);
  });

  it('화면이 사라지면 시계를 멈춘다', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const { unmount } = renderHook(() => useNow());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('탭·창으로 돌아오거나 뒤로 가기로 되살아나거나 연결이 돌아오면 바로 읽는다 (D-165)', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 8, 25, 23, 59));
    const { result, unmount } = renderHook(() => [useNow(), useNow()]);
    const events: [EventTarget, string][] = [[document, 'visibilitychange'], [window, 'focus'], [window, 'pageshow'], [window, 'online']];
    events.forEach(([target, name], i) => {
      vi.setSystemTime(new Date(2026, 8, 26 + i, 9, 0));
      act(() => void target.dispatchEvent(new Event(name)));
      expect(result.current.map((now) => now.getDate())).toEqual([26 + i, 26 + i]);
    });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
