"use client";

import { useEffect, useState, type RefObject } from 'react';

/** 목록 폭 280 + 간격 16 (day-list.html) */
export const DAY_LIST_SPACE = 296;
/** 시간표가 이보다 좁아지면 목록을 접는다 (D-135) */
export const MIN_TIMETABLE_WIDTH = 480;

type UserChoice = 'open' | 'closed' | null;

/**
 * PC 일간 날짜별 목록의 펼침 상태 (D-135). 서버·브라우저에 저장하지 않고 일간을 다시 열면 폭으로 다시 정한다.
 * - 직접 고르지 않았으면 폭을 따른다: 시간표 480px 이상 남으면 펼침, 아니면 접힘 (넓어지면 다시 펼침)
 * - 사용자가 직접 접었으면 넓어져도 그대로 접어 둔다
 * - 사용자가 펼쳤는데 사이드바 열기·창 줄임으로 공간이 부족해지면 겹치지 않게 접는다 (좁은 폭에서 펼친 건 그대로)
 */
export function useDayListOpen(rowRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [width, setWidth] = useState<number | null>(null);
  const [userChoice, setUserChoice] = useState<UserChoice>(null);

  useEffect(() => {
    const element = rowRef.current;
    if (!element || !enabled) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [rowRef, enabled]);

  const fits = width === null || width - DAY_LIST_SPACE >= MIN_TIMETABLE_WIDTH;
  // 넉넉하다가 부족해진 순간에만 사용자가 펼친 것을 풀어 준다 (이전 값과 비교, effect 대신 렌더 중)
  const [prevFits, setPrevFits] = useState(fits);
  if (fits !== prevFits) {
    setPrevFits(fits);
    if (!fits && userChoice === 'open') setUserChoice(null);
  }

  const isOpen = userChoice === 'closed' ? false : userChoice === 'open' ? true : fits;
  return { isOpen, open: () => setUserChoice('open'), close: () => setUserChoice('closed') };
}
