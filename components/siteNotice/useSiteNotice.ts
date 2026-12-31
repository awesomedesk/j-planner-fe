"use client";

import { useEffect } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { loadSiteNotice, selectSiteNotice } from '@store/slices/siteNoticeSlice';
import { useNow } from '@utils/hooks/useNow';
import { isPosted } from '@utils/siteNotice/siteNotice';

/** 받아 둔 공지 중 지금 게시 중인 것. 받지는 않는다 (둘러보기처럼 띠가 없는 화면에서도 쓰는 링크용) */
export function usePostedNotice() {
  const { notice } = useAppSelector(selectSiteNotice);
  const now = useNow().getTime();
  return { notice: notice && isPosted(notice, now) ? notice : null, now };
}

/** 공지를 (아직 안 받았으면) 받아서 준다 (D-142, #510) */
export function useSiteNotice() {
  const dispatch = useAppDispatch();
  const { status, isLoading } = useAppSelector(selectSiteNotice);

  useEffect(() => {
    if (status === 'idle') void dispatch(loadSiteNotice());
  }, [status, dispatch]);

  return { ...usePostedNotice(), status, isLoading, reload: () => void dispatch(loadSiteNotice()) };
}
