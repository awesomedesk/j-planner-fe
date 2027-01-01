"use client";

import { useEffect, useRef } from 'react';

import type { LocalDate } from '@/types/api';

/**
 * 빈 날의 [일정 추가]로 저장한 뒤 새 일정 항목에 초점 (#443, #543)
 * 일정 창은 닫히며 [일정 추가]에 초점을 돌려주지만, 목록을 다시 받으면 그 버튼이 없어져 초점이 문서 처음이나 가까운 머리 버튼으로 간다
 * @returns containerRef: 항목(li)이 들어 있는 곳, markAdd: [일정 추가]를 누를 때 부른다
 */
export function useFocusAddedItem<T extends HTMLElement>(date: LocalDate, hasItems: boolean) {
  const containerRef = useRef<T>(null);
  /** [일정 추가]를 누른 날짜 */
  const addPressedOn = useRef<LocalDate | null>(null);

  useEffect(() => {
    if (!hasItems) return;
    const cameFromAdd = addPressedOn.current === date;
    addPressedOn.current = null;
    const active = document.activeElement;
    if (!cameFromAdd || (active !== document.body && !containerRef.current?.contains(active))) return;
    containerRef.current?.querySelector<HTMLElement>('li button')?.focus();
  }, [hasItems, date]);

  const markAdd = () => {
    addPressedOn.current = date;
  };
  return { containerRef, markAdd };
}
