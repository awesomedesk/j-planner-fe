"use client";

import { usePostedNotice } from './useSiteNotice';

export const NOTICE_PATH = '/notice';

/** 약관·문의 링크 줄의 '공지' — 게시 중인 공지가 있을 때만 (v1.10, #510) */
export default function NoticeLink() {
  const { notice } = usePostedNotice();
  if (!notice) return null;
  return (
    <a href={NOTICE_PATH} className="rounded-lg px-3 py-2 text-[13px] text-tp-muted underline-offset-2 hover:underline">
      공지
    </a>
  );
}
