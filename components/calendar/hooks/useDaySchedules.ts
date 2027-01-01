"use client";

import { useEffect, useState } from 'react';
import { useStore } from 'react-redux';

import type { LocalDate, Schedule } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import type { RootState } from '@store/store';
import { selectCategoryFilter, selectDataRevision } from '@store/slices/calendarSlice';
import { isSameScheduleQuery, refreshSchedules, selectScheduleRange, selectScheduleStatus, selectSchedules } from '@store/slices/scheduleSlice';
import { scheduleApi } from '@utils/api';

import { useKnownQuery } from './useKnownQuery';

/** 그날 일정 목록이 무엇을 보여 줄지 (D-168) */
export interface DaySchedules {
  schedules: Schedule[];
  isFailed: boolean;
  /** 비어 있다고 해도 되는지 */
  isKnown: boolean;
  isFiltered: boolean;
  onRetry: () => void;
}

const covers = (range: { from: LocalDate; to: LocalDate } | null, date: LocalDate) => range !== null && range.from <= date && date <= range.to;

/**
 * 모바일 날짜 시트·폴드 날짜 패널의 그날 일정 (MO-17 · FOLD-01, D-168 #545)
 * - 달력이 받아 둔 기간 안의 날이면 그대로 쓴다 (새 요청 없음)
 * - 폴드에서 미니 달력으로 달력에 보이지 않는 날을 고르면 그날만 따로 받는다. 달력 자료를 다시 받으면 함께 다시
 * @param isShown 목록이 화면에 보이는지. 안 보이면 따로 받지 않는다
 */
export function useDaySchedules(date: LocalDate, isShown: boolean): DaySchedules {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const schedules = useAppSelector(selectSchedules);
  const status = useAppSelector(selectScheduleStatus);
  const range = useAppSelector(selectScheduleRange);
  const categoryFilter = useAppSelector(selectCategoryFilter);
  const revision = useAppSelector(selectDataRevision);

  const isInRange = covers(range, date);
  const outKey = JSON.stringify([date, categoryFilter]);
  const [out, setOut] = useState<{ key: string; schedules: Schedule[]; isFailed: boolean } | null>(null);
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    // 달을 넘길 때는 달력이 방금 새 기간을 부탁했을 수 있어 지금 값으로 본다
    const requested = store.getState().schedule.range;
    if (!isShown || requested === null || covers(requested, date)) return;
    let isActive = true;
    const finish = (next: Schedule[] | null) =>
      isActive && setOut((prev) => ({ key: outKey, schedules: next ?? (prev?.key === outKey ? prev.schedules : []), isFailed: next === null }));
    const load = categoryFilter?.length === 0 ? Promise.resolve([]) : scheduleApi.getList({ from: date, to: date, ...(categoryFilter && { categoryId: categoryFilter }) });
    load.then(finish, () => finish(null));
    return () => {
      isActive = false;
    };
    // schedules: 저장·삭제 뒤 달력이 다시 받으면 이날도 다시
  }, [store, isShown, isInRange, date, categoryFilter, outKey, revision, retries, schedules]);

  const query = range && { from: range.from, to: range.to, ...(categoryFilter && { categoryId: categoryFilter }) };
  const isCurrent = query !== null && isSameScheduleQuery(range, query);
  const isOutCurrent = out?.key === outKey;
  const isFailed = isInRange ? isCurrent && status === 'failed' : isOutCurrent && out.isFailed;
  const isLoaded = isInRange ? isCurrent && status === 'succeeded' : isOutCurrent && !out.isFailed;
  const isKnown = useKnownQuery(isInRange ? JSON.stringify(query) : outKey, { isLoaded, isFailed });

  return {
    schedules: isInRange ? schedules : isOutCurrent ? out.schedules : [],
    isFailed,
    isKnown,
    isFiltered: categoryFilter !== null,
    onRetry: () => (isInRange ? void dispatch(refreshSchedules()) : setRetries((count) => count + 1)),
  };
}
