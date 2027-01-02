import { useEffect, useRef } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { dayChanged, selectDataRevision, selectKnownToday } from '@store/slices/calendarSlice';
import { selectIsCovered } from '@store/slices/noticeSlice';
import { todayInSeoul } from '@utils/date/dateUtils';
import { focusMain } from '@utils/dom/returnFocus';
import { useNow } from '@utils/hooks/useNow';
import { hasUnsaved } from '@utils/unsavedWarning';

/** 글자나 날짜를 넣는 칸 (체크 상자만 있는 필터 목록·메뉴는 입력 창이 아니다) */
const FIELD = ':is(textarea, select, input:not([type="checkbox"], [type="radio"]))';
/** 입력 창이 열려 있거나, 저장하지 않은 글이 있거나, 본문의 글 칸(모바일 일기 탭)에 초점이 있는지 */
const isWriting = () => hasUnsaved() || document.querySelector(`[role="dialog"] ${FIELD}, main textarea:focus`) !== null;

/**
 * 켜 둔 화면에서 날이 바뀔 때 (D-165, #545)
 * - 날짜가 바뀐 것을 알면 일정·Todo·D-Day·일기 표시를 종류마다 한 번 다시 받는다 (dataRevision)
 * - 오늘을 따라가는 상태면 새 오늘로 옮긴다. 쓰는 중이면 옮기지 않고, 그 뒤로도 '오늘'을 누를 때까지 그대로 둔다
 * - 계정을 확인하느라 화면을 가린 동안에는 기다린다 (쓰던 칸의 초점이 돌아온 뒤에 본다, #558)
 * - 연결이 끊겨 있으면 이전 자료를 두고, 돌아왔을 때(online → useNow) 처리한다
 */
export function useDayChange() {
  const dispatch = useAppDispatch();
  const now = useNow();
  const knownToday = useAppSelector(selectKnownToday);
  const isCovered = useAppSelector(selectIsCovered);
  const revision = useAppSelector(selectDataRevision);
  /** 날이 바뀌기 직전의 초점 */
  const focused = useRef<Element | null>(null);

  useEffect(() => {
    const today = todayInSeoul(now);
    if (today === knownToday || !navigator.onLine || isCovered) return;
    focused.current = document.activeElement;
    dispatch(dayChanged({ today, canMove: !isWriting() }));
  }, [dispatch, now, knownToday, isCovered]);

  // 초점은 옮기지 않는다. 초점이 있던 날짜 버튼이 새 달에 없을 때만 본문으로
  useEffect(() => {
    const before = focused.current;
    focused.current = null;
    if (before && !before.isConnected) focusMain();
  }, [revision]);
}
