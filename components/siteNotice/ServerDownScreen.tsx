"use client";

import { useEffect, useRef } from 'react';

import ThemeButton from '@components/button/ThemeButton';
import PolicyLinks from '@components/public/PolicyLinks';
import type { SessionError } from '@store/slices/authSlice';
import { formatDayTitle, formatSeoulClock, formatTimeOfDay, todayInSeoul } from '@utils/date/dateUtils';
import { focusMainWhenShown } from '@utils/dom/returnFocus';
import { useNow } from '@utils/hooks/useNow';

import { NOTICE_CARD_CENTER, NOTICE_CARD_TITLE, RETRY_BUTTON } from './cardStyles';
import NoticeLink from './NoticeLink';
import SiteNoticeBand from './SiteNoticeBand';
import { useRetry } from './useRetry';
import { useSiteNotice } from './useSiteNotice';

interface ServerDownScreenProps {
  error?: SessionError;
  isRetrying: boolean;
  onRetry: () => void;
}

/**
 * ServerDownScreen - 연결 안내·점검 중 (D-142 · v1.10, #510)
 * 서버가 503 MAINTENANCE로 답하면 점검 중, 나머지는 연결 안내. 끝나는 시각은 날짜로 왔고 아직 안 지났을 때만, 기기 시간대와 상관없이 한국 시간으로 (D-165).
 * 공지 파일도 [다시 시도]할 때 함께 다시 받는다. 눌러서 성공하면 버튼이 화면과 함께 없어지므로 새 화면 본문으로 초점을 넘긴다.
 */
export default function ServerDownScreen({ error, isRetrying, onRetry }: ServerDownScreenProps) {
  const { reload } = useSiteNotice();
  const pressed = useRef(false);
  useEffect(
    () => () => {
      if (pressed.current) focusMainWhenShown();
    },
    []
  );
  const retry = useRetry(isRetrying, () => {
    pressed.current = true;
    onRetry();
    reload();
  });
  const now = useNow().getTime();
  const isMaintenance = error?.code === 'MAINTENANCE';
  const endsAt = isMaintenance && error.retryAt !== undefined && error.retryAt > now ? new Date(error.retryAt) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-tp-bg text-tp-text">
      <SiteNoticeBand />
      <header className="p-4 text-center">
        <b className="inline-flex min-h-11 items-center">J&apos;s Planner</b>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-4 pb-6 pt-2 outline-none">
        <section className={NOTICE_CARD_CENTER}>
          <h1 className={NOTICE_CARD_TITLE}>{isMaintenance ? '지금은 점검 중이에요' : '서버에 연결할 수 없어요'}</h1>
          <p>{isMaintenance ? '점검이 끝난 뒤 다시 시도해 주세요.' : '잠시 후 다시 시도하세요.'}</p>
          {endsAt && (
            <p className="rounded-[9px] bg-tp-panel px-3.5 py-2 font-bold text-tp-text">
              끝나는 시각{' '}
              <time dateTime={endsAt.toISOString()}>
                {formatDayTitle(todayInSeoul(endsAt))} {formatTimeOfDay(formatSeoulClock(endsAt), '12H')}
              </time>
            </p>
          )}
          <ThemeButton variant="primary" size="md" className={RETRY_BUTTON} aria-disabled={isRetrying} onClick={retry.onRetry}>
            다시 시도
          </ThemeButton>
        </section>
        <p role="status" className="sr-only">
          {retry.message}
        </p>
      </main>
      <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 p-4 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_button]:min-h-11">
        <NoticeLink />
        <PolicyLinks />
        <a href="/contact" className="rounded-lg px-3 py-2 text-[13px] text-tp-muted underline-offset-2 hover:underline">
          문의
        </a>
      </footer>
    </div>
  );
}
