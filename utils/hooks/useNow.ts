"use client";

import { useEffect, useState } from 'react';

/** 현재 시각을 다시 읽는 간격 (현재 시각 선이 분 단위라 1분) */
export const NOW_REFRESH_MS = 60_000;

/** 화면에 있는 useNow들. 한 시계를 같이 써서 '오늘' 표시가 모두 한 번에 바뀐다 */
const listeners = new Set<(now: Date) => void>();
let timer: number | null = null;

/** 지금 시각을 바로 다시 읽어 모두에게 알린다 (1분마다, 돌아올 때, '오늘'을 누를 때) */
export const refreshNow = () => {
  const now = new Date();
  listeners.forEach((listener) => listener(now));
};
const refreshWhenVisible = () => {
  if (document.visibilityState === 'visible') refreshNow();
};

/** 탭·창으로 돌아올 때, 뒤로 가기로 되살아날 때, 연결이 돌아올 때 (D-165) */
const WAKE_EVENTS = ['focus', 'pageshow', 'online'] as const;

const subscribe = (listener: (now: Date) => void) => {
  listeners.add(listener);
  if (timer === null) {
    timer = window.setInterval(refreshNow, NOW_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    WAKE_EVENTS.forEach((name) => window.addEventListener(name, refreshNow));
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || timer === null) return;
    window.clearInterval(timer);
    timer = null;
    document.removeEventListener('visibilitychange', refreshWhenVisible);
    WAKE_EVENTS.forEach((name) => window.removeEventListener(name, refreshNow));
  };
};

/**
 * 지금 시각 — 1분마다, 그리고 화면으로 돌아올 때 바뀐다
 * 달력 화면은 모두 이 값으로 '오늘'(`todayInSeoul`)과 현재 시각 선을 정한다.
 * 앱을 켜 둔 채 자정을 넘겨도 오늘 강조가 다음 날로 옮겨 간다 (CAL-06).
 */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => subscribe(setNow), []);
  return now;
}
