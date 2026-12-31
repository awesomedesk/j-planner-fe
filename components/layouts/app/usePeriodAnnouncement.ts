import { useState } from 'react';

import type { CalendarViewMode } from '@/types/calendar';

/**
 * 이전·다음·오늘·밀기로 보는 기간이 바뀌면 화면 읽기에 한 번 알릴 말 (US-44, #523)
 * 처음 열 때와 보기를 바꿀 때는 비운다 — 보기는 누른 버튼의 이름과 상태로 알 수 있다
 */
export function usePeriodAnnouncement(title: string, viewMode: CalendarViewMode) {
  const [shown, setShown] = useState({ title, viewMode, message: '' });
  if (shown.title !== title || shown.viewMode !== viewMode) {
    setShown({ title, viewMode, message: shown.viewMode === viewMode ? title : '' });
  }
  return shown.message;
}
