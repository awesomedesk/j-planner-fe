"use client";

import { useEffect, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';

import { loadSettings } from './loadSettings';

/**
 * SettingsLoader - 달력을 거치지 않고 바로 연 로그인 화면(`/me`)도 저장한 색 테마를 따르게 설정을 받는다 (#521)
 * 이미 받아 둔 설정이 있으면 다시 받지 않는다. 화면은 기다리지 않고, 처음 화면도 함께 정해 두어 달력으로 가면 바로 그려진다 (#443)
 */
export default function SettingsLoader() {
  const dispatch = useAppDispatch();
  const hasSettings = useAppSelector((state) => state.settings.status === 'loaded');
  const [isNeeded] = useState(!hasSettings);
  useEffect(() => {
    if (isNeeded) void loadSettings(dispatch);
  }, [dispatch, isNeeded]);
  return null;
}
