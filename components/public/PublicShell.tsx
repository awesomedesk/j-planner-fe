import Link from 'next/link';
import type { ReactNode } from 'react';

import PublicFooter from './PublicFooter';

interface PublicShellProps {
  children: ReactNode;
  showLogin?: boolean;
  /** '본문 바로가기'가 갈 제목의 id (약관·처리방침만) */
  skipTo?: string;
  /** 머리 위 띠 (첫 화면의 공지, #510) */
  topBanner?: ReactNode;
}

/**
 * 공개 화면 틀 (US-39, 06 SITE-01/02/04/06/07) — 위 로고 'J's Planner'(→ /, D-107)·[로그인] · 가운데 읽기 좋은 폭 · 아래 공통 링크.
 * 메인은 본문에 [로그인]이 있어 위 [로그인]을 빼고(showLogin=false) 쓴다.
 * 긴 문서(약관·처리방침)만 skipTo로 '본문 바로가기'(첫 Tab)를 두고, 인쇄할 때 위·아래 줄을 뺀다 (#494).
 * 로그인 확인·회원 API를 부르지 않는다 (공개 문서는 로그인/로그아웃 모두 열림).
 */
export default function PublicShell({ children, showLogin = true, skipTo, topBanner }: PublicShellProps) {
  const printHidden = skipTo ? 'print:hidden' : '';
  return (
    <div className="flex min-h-dvh flex-col bg-tp-bg text-tp-text">
      {skipTo && (
        <a href={`#${skipTo}`} className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-lg focus:bg-white focus:px-3.5 focus:py-2.5 focus:text-ink focus:underline">
          본문 바로가기
        </a>
      )}
      {topBanner}
      <header className={`mx-auto flex w-full max-w-[880px] items-center justify-between gap-3 px-4 py-4 ${printHidden}`}>
        <Link href="/" className="text-lg font-bold">
          J&apos;s Planner
        </Link>
        {showLogin && (
          <a href="/login" className="rounded-lg px-3 py-2 text-[13px] font-medium underline-offset-2 hover:underline">
            로그인
          </a>
        )}
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-4 pb-6 outline-none">{children}</main>
      <div className={printHidden}>
        <PublicFooter />
      </div>
    </div>
  );
}
