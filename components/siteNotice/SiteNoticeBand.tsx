"use client";

import { useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import Icon from '@components/icons/LineIcon';
import { selectSiteNotice, siteNoticeClosed } from '@store/slices/siteNoticeSlice';
import { focusMain } from '@utils/dom/returnFocus';
import { isHidden, loadNoticeClose, saveNoticeClose } from '@utils/storage/noticeCloseStorage';

import { NOTICE_PATH } from './NoticeLink';
import { useSiteNotice } from './useSiteNotice';

/**
 * SiteNoticeBand - 화면 맨 위 공지 띠 (D-142 · 공통 규칙 v1.10, #510)
 * 첫 화면·로그인·플래너·연결 안내의 각 틀 안에 넣는다 (바깥에 얹으면 화면 높이가 넘친다). 둘러보기에는 넣지 않는다.
 * 공지가 없거나 읽지 못하면 아무것도 그리지 않는다. 닫으면 24시간 숨기고, 제목·본문이 바뀌면 바로 다시 보인다.
 * [자세히]는 앱 안 이동이 아니라 페이지를 새로 연다 — 저장하지 않은 글이 있으면 브라우저 경고가 뜨게 (D-142 3)
 */
export default function SiteNoticeBand() {
  const dispatch = useAppDispatch();
  const { notice, now } = useSiteNotice();
  const { closed } = useAppSelector(selectSiteNotice);
  const [saved] = useState(() => (typeof window === 'undefined' ? null : loadNoticeClose()));
  if (!notice) return null;

  const isVisible = !isHidden(closed ?? saved, notice.id, now);
  const close = () => {
    const next = { id: notice.id, at: Date.now() };
    saveNoticeClose(next);
    dispatch(siteNoticeClosed(next));
    focusMain();
  };

  return (
    <>
      {isVisible && (
        <>
          <a
            href="#main"
            onClick={(event) => {
              event.preventDefault();
              focusMain();
            }}
            className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-lg focus:bg-white focus:px-3.5 focus:py-2.5 focus:text-sm focus:text-ink focus:underline"
          >
            본문 바로가기
          </a>
          <aside
            aria-label="공지"
            className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 break-keep border-b border-tp-secondary-line bg-tp-secondary py-1 pl-[18px] pr-3 text-sm leading-[1.45] text-tp-text [overflow-wrap:anywhere]"
          >
            <span aria-hidden="true" className="whitespace-nowrap rounded-full border border-tp-primary px-2 py-px text-xs font-bold">
              공지
            </span>
            <p className="my-1 line-clamp-2 min-w-0 flex-[1_1_120px] font-semibold">{notice.title}</p>
            <a
              href={NOTICE_PATH}
              className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap font-bold underline underline-offset-[3px]"
            >
              자세히 <span className="sr-only">(공지 전체 보기)</span>
            </a>
            <button type="button" aria-label="공지 하루 동안 닫기" onClick={close} className="inline-flex h-11 w-11 shrink-0 items-center justify-center">
              <Icon name="close" size={18} />
            </button>
          </aside>
        </>
      )}
      <p role="status" className="sr-only">
        {closed?.id === notice.id && !isVisible && '공지를 닫았어요.'}
      </p>
    </>
  );
}
