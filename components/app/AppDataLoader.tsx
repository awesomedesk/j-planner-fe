"use client";

import { useEffect, useState, type ReactNode } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { fetchCategories } from '@store/slices/categorySlice';
import { setViewMode } from '@store/slices/calendarSlice';
import { fetchSettings } from '@store/slices/settingsSlice';
import { loadLastView, resolveStartView } from '@utils/storage/lastViewStorage';
import { showNotice } from '@store/slices/noticeSlice';

/**
 * AppDataLoader - 앱을 열 때 공통으로 쓰는 데이터를 받는다 (08-api-design 11절)
 * 카테고리와 설정(`/settings`, 사이드바 US-19~21·달력 설정 US-26). 설정을 받으면 처음 화면(US-27)으로, 못 받으면 기본값
 *
 * children(달력 화면)은 설정을 받고 처음 화면까지 정한 뒤에 그린다 — 기본값(일요일 시작·월간)이 잠깐 보였다가
 * 날짜 칸이 밀리지 않게 (#443). 실패하면(응답 없음은 10초) 기본값으로 그리고, 이미 받아 둔 설정이 있으면 바로 그린다
 */
export default function AppDataLoader({ children }: { children?: ReactNode }) {
  const dispatch = useAppDispatch();
  const hasSettings = useAppSelector((state) => state.settings.status === 'loaded');
  const [isReady, setIsReady] = useState(hasSettings);

  useEffect(() => {
    dispatch(fetchCategories())
      .unwrap()
      .catch((message: string) => dispatch(showNotice(message, 'error')));
    // 설정을 받으면 처음 화면으로 (US-27, D-029·030). 못 받으면 기본(월간) 그대로
    void dispatch(fetchSettings())
      .unwrap()
      .then((settings) => dispatch(setViewMode(resolveStartView(settings.startView, loadLastView()))))
      .catch(() => undefined)
      .finally(() => setIsReady(true));
  }, [dispatch]);

  return isReady ? children : <div className="h-dvh bg-tp-bg" />;
}
