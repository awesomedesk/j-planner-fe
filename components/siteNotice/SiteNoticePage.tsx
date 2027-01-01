"use client";

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import ThemeButton, { themeButtonClass } from '@components/button/ThemeButton';
import PublicShell from '@components/public/PublicShell';
import { focusMain } from '@utils/dom/returnFocus';
import { todayInSeoul } from '@utils/date/dateUtils';
import { formatEffectiveDate } from '@utils/content/publicDocs';

import { NOTICE_CARD, NOTICE_CARD_CENTER, NOTICE_CARD_TITLE, RETRY_BUTTON } from './cardStyles';
import { useRetry } from './useRetry';
import { useSiteNotice } from './useSiteNotice';

/**
 * SiteNoticePage - 공지 화면 `/notice` (D-142 · v1.10, #510)
 * 본문은 글자 그대로(줄바꿈 유지) 보여준다. 게시 전·게시 끝난 공지는 없는 것으로 본다. 이 화면에는 띠를 넣지 않는다.
 */
export default function SiteNoticePage() {
  const { notice, status, isLoading, reload } = useSiteNotice();
  const { message, onRetry } = useRetry(isLoading, reload);

  // 다시 시도해서 성공하면 눌렀던 버튼이 없어지므로 본문으로 초점을 옮긴다
  const wasFailed = useRef(false);
  useEffect(() => {
    if (wasFailed.current && status === 'ready') focusMain();
    wasFailed.current = status === 'failed';
  }, [status]);

  return (
    <PublicShell>
      {status === 'failed' ? (
        <section className={NOTICE_CARD_CENTER}>
          <h1 className={NOTICE_CARD_TITLE}>공지를 불러오지 못했어요</h1>
          <p>잠시 후 다시 시도하세요.</p>
          <ThemeButton variant="primary" size="md" className={RETRY_BUTTON} aria-disabled={isLoading} onClick={onRetry}>
            다시 시도
          </ThemeButton>
        </section>
      ) : status !== 'ready' ? (
        <p className="py-7 text-center text-sm text-tp-muted">공지를 불러오고 있어요.</p>
      ) : notice ? (
        <article className={NOTICE_CARD}>
          <p className="text-[13px] text-tp-muted">공지</p>
          <h1 className={NOTICE_CARD_TITLE}>{notice.title}</h1>
          <NoticeDate startsAt={notice.startsAt} />
          <p className="whitespace-pre-wrap">{notice.body}</p>
        </article>
      ) : (
        <section className={NOTICE_CARD_CENTER}>
          <h1 className={NOTICE_CARD_TITLE}>지금은 공지가 없어요</h1>
          <Link href="/" className={`${themeButtonClass('primary', 'md')} min-h-11 !px-[18px]`}>
            첫 화면으로
          </Link>
        </section>
      )}
      <p role="status" className="sr-only">
        {message}
      </p>
    </PublicShell>
  );
}

function NoticeDate({ startsAt }: { startsAt: number }) {
  const date = todayInSeoul(new Date(startsAt)); // 한국 날짜 (D-165)
  return (
    <p className="text-[13px] text-tp-muted">
      게시일 <time dateTime={date}>{formatEffectiveDate(date)}</time>
    </p>
  );
}
