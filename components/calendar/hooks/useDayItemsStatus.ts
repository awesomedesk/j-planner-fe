"use client";

import type { LocalDate } from '@/types/api';
import { useAppSelector } from '@/app/hooks';
import { selectCategoryFilter } from '@store/slices/calendarSlice';
import { isSameScheduleQuery, selectScheduleRange, selectScheduleStatus } from '@store/slices/scheduleSlice';
import { isSameScheduledTodoQuery, selectScheduledTodoQuery, selectScheduledTodoStatus } from '@store/slices/todoSlice';

import { useKnownQuery } from './useKnownQuery';

/**
 * 일정과 시간 지정 Todo를 함께 보여 주는 목록이 '비어 있음'이라고 해도 되는지 (#543)
 * - isFailed: 둘 중 하나라도 이 기간 받기에 실패
 * - isKnown: 둘 다 이 기간을 받았다. 저장 뒤 같은 기간을 다시 받는 동안에도 그대로 (안내가 깜빡이지 않게)
 * - isFiltered: 카테고리 필터를 고른 상태 → 비어 보여도 다른 카테고리에는 있을 수 있다
 */
export function useDayItemsStatus({ from, to }: { from: LocalDate; to: LocalDate }) {
  const categoryFilter = useAppSelector(selectCategoryFilter);
  const scheduleStatus = useAppSelector(selectScheduleStatus);
  const scheduleRange = useAppSelector(selectScheduleRange);
  const todoStatus = useAppSelector(selectScheduledTodoStatus);
  const todoQuery = useAppSelector(selectScheduledTodoQuery);

  const query = categoryFilter ? { from, to, categoryId: categoryFilter } : { from, to };
  const isCurrent = isSameScheduleQuery(scheduleRange, query) && isSameScheduledTodoQuery(todoQuery, query);
  const isFailed = isCurrent && (scheduleStatus === 'failed' || todoStatus === 'failed');
  const isLoaded = isCurrent && scheduleStatus === 'succeeded' && todoStatus === 'succeeded';

  const isKnown = useKnownQuery(JSON.stringify(query), { isLoaded, isFailed });

  return { isFailed, isKnown, isFiltered: categoryFilter !== null };
}
