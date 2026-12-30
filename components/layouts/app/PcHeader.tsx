"use client";

import ThemeButton from '@components/button/ThemeButton';
import Icon from '@components/icons/LineIcon';
import type { ReactNode } from 'react';

import type { CalendarViewMode, PcViewMode } from '@/types/calendar';

import type { AddTarget } from './addMenuItems';
import PcAddMenu from './PcAddMenu';
import { VIEW_MODE_LABEL } from './appLayoutUtils';

interface PcHeaderProps {
  /** 가운데 날짜 제목 (월간 `2026년 9월`, 주간 `9월 20일 – 26일`) */
  title: string;
  /** 1100px 미만에서 대신 보일 짧은 제목 (해가 걸친 주, #504). 화면 읽기에는 늘 title */
  shortTitle?: string;
  viewMode: CalendarViewMode;
  onChangeViewMode: (viewMode: CalendarViewMode) => void;
  /** ‹ › 날짜 이동 (-1 이전, +1 다음) · 오늘 (US-09) */
  onMove: (step: number) => void;
  onToday: () => void;
  /** 추가 메뉴에서 고른 항목 (일정 / Todo / D-Day) */
  onSelectAdd: (target: AddTarget) => void;
  /** 카테고리 필터 드롭다운 (US-11) */
  categoryFilter: ReactNode;
  /** 맨 끝 ⚙ '설정 및 계정' (D-109, US-34 D-072) — 설정·계정 진입점은 이것 하나 */
  account?: ReactNode;
  className?: string;
}

/**
 * PcHeader - PC·태블릿 헤더 한 줄 (D-017, 768px 이상)
 * 서비스명 · 이전/날짜/다음 · 오늘 · 카테고리 필터 · 월/주/일 · 추가 · ⚙ 설정 및 계정(D-109)
 *
 * 태블릿(768~1023px)은 줄여서 보여준다: 필터는 '전체', 추가는 아이콘만 (TAB-01).
 * 날짜 이동: ‹ ›는 보기 단위(월간 한 달, 주간 한 주, 일간 하루), '오늘'은 태블릿에도 둔다 (US-09, D-037).
 * 카테고리 필터는 드롭다운(US-11, D-015). 추가는 일정 입력 창을 연다 (US-05).
 */
export default function PcHeader({
  title,
  shortTitle,
  viewMode,
  onChangeViewMode,
  onMove,
  onToday,
  onSelectAdd,
  categoryFilter,
  account,
  className = '',
}: PcHeaderProps) {
  return (
    <header
      aria-label="달력 도구"
      className={`h-[60px] shrink-0 items-center justify-between gap-3 bg-tp-primary px-3 text-tp-on-primary pc:pl-5 pc:pr-4 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2 pc:gap-2.5">
        <div className="mr-1.5 whitespace-nowrap text-[17px] font-bold pc:mr-[18px] pc:text-[19px]">J&apos;s Planner</div>
        <ThemeButton iconOnly aria-label="이전" onClick={() => onMove(-1)}>
          <Icon name="chevronLeft" />
        </ThemeButton>
        <h1 className="whitespace-nowrap text-center text-[17px] font-bold pc:min-w-[140px] pc:text-[19px]">
          {shortTitle ? (
            <>
              <span className="sr-only min-[1100px]:not-sr-only">{title}</span>
              {/* 768px에 겨우 들어가지 않아 800px 미만은 글자도 조금 줄인다 */}
              <span aria-hidden="true" className="max-[799px]:text-[15px] min-[1100px]:hidden">
                {shortTitle}
              </span>
            </>
          ) : (
            title
          )}
        </h1>
        <ThemeButton iconOnly aria-label="다음" onClick={() => onMove(1)}>
          <Icon name="chevronRight" />
        </ThemeButton>
        <ThemeButton onClick={onToday}>오늘</ThemeButton>
      </div>

      <div className="flex shrink-0 items-center gap-2 pc:gap-3">
        {categoryFilter}

        <div role="group" aria-label="보기 전환" className="inline-flex gap-0.5 rounded-[10px] border border-tp-line bg-tp-panel p-[3px]">
          {(Object.keys(VIEW_MODE_LABEL) as PcViewMode[]).map((mode) => {
            const isActive = mode === viewMode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChangeViewMode(mode)}
                className={`rounded-[7px] px-3.5 py-[7px] text-[13px] ${
                  isActive ? 'bg-tp-primary font-semibold text-tp-on-primary' : 'font-medium text-tp-text'
                }`}
              >
                {VIEW_MODE_LABEL[mode]}
              </button>
            );
          })}
        </div>

        <PcAddMenu onSelect={onSelectAdd} />

        {account}
      </div>
    </header>
  );
}
