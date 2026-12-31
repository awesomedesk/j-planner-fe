"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import ThemeButton from '@components/button/ThemeButton';
import Icon from '@components/icons/LineIcon';
import { usePopupKeys } from '@utils/hooks/usePopupKeys';
import type { CalendarViewMode } from '@/types/calendar';

import { MOBILE_VIEW_MODE_LABEL, MOBILE_VIEW_OPTIONS } from './appLayoutUtils';

interface MobileHeaderProps {
  /** 가운데 날짜 제목 (월간 `2026년 9월`, 주간 `9월 20일 – 26일`) */
  title: string;
  viewMode: CalendarViewMode;
  onChangeViewMode: (viewMode: CalendarViewMode) => void;
  /** 화면 선택 줄의 '오늘' (US-09, D-048: 하나만) */
  onToday: () => void;
  /** 머리 줄 날짜 양옆 < > (일간 Todo·일기 탭, D-049). 없으면 날짜만 */
  onMoveDay?: (step: number) => void;
  /** 카테고리 필터 버튼 + 아래 시트 (US-11, MO-06) */
  categoryFilter: ReactNode;
  onClickMenu?: () => void;
  onClickSettings?: () => void;
  className?: string;
}

/**
 * MobileHeader - 모바일 헤더 (768px 미만, MO-01·FOLD-01)
 * 위 줄: 메뉴 · 제목(날짜) · ⚙ 설정 및 계정 (D-109)
 * 아래 줄(화면 선택 줄): 화면 선택 드롭다운 · 오늘 | 카테고리 필터
 * 날짜를 옮기는 것은 달력을 좌우로 밀어서 한다 (D-025). 필터는 아래 시트(US-11). 메뉴(US-28)·설정(US-26)은 각 스토리에서.
 */
export default function MobileHeader({
  title,
  viewMode,
  onChangeViewMode,
  onToday,
  onMoveDay,
  categoryFilter,
  onClickMenu,
  onClickSettings,
  className = '',
}: MobileHeaderProps) {
  return (
    <header aria-label="모바일 머리" className={`shrink-0 flex-col ${className}`}>
      {/* 확대 등으로 좁아 긴 기간 제목이 여러 줄이 되면 줄 높이가 함께 늘어난다. 아주 좁으면 바깥 여백·버튼 폭을 줄여 제목 자리를 만들되, 설정 및 계정은 44×44를 지킨다 (#443, D-109) */}
      <div className="flex min-h-[52px] items-center justify-between bg-tp-primary px-3 text-tp-on-primary max-[279px]:px-0">
        <button type="button" data-account-entry="menu" aria-label="메뉴" onClick={onClickMenu} className="inline-flex h-11 w-11 shrink-0 max-[279px]:w-9 items-center justify-center">
          <Icon name="menu" size={20} />
        </button>
        {/* 320px를 200%로 확대한 폭(160px)처럼 날짜 자리가 없으면 이전·다음 날 버튼이 날짜 아랫줄로 (#443) */}
        <div className="flex min-w-0 items-center gap-1 max-[279px]:gap-0 max-[189px]:flex-wrap max-[189px]:justify-center">
          {onMoveDay && (
            <button type="button" aria-label="이전 날" onClick={() => onMoveDay(-1)} className="inline-flex h-11 w-9 shrink-0 max-[279px]:w-7 items-center justify-center">
              <Icon name="chevronLeft" size={20} />
            </button>
          )}
          <h1 className="min-w-0 max-[189px]:order-first max-[189px]:w-full text-balance break-keep py-1 text-center text-[17px] font-bold leading-tight">{title}</h1>
          {onMoveDay && (
            <button type="button" aria-label="다음 날" onClick={() => onMoveDay(1)} className="inline-flex h-11 w-9 shrink-0 max-[279px]:w-7 items-center justify-center">
              <Icon name="chevronRight" size={20} />
            </button>
          )}
        </div>
        <button
          type="button"
          data-account-entry="gear"
          aria-label="설정 및 계정"
          aria-haspopup="dialog"
          onClick={onClickSettings}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <Icon name="gear" size={20} />
        </button>
      </div>

      {/* 확대 등으로 좁으면 필터가 아랫줄로 (#443) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-1.5">
        <div className="flex shrink-0 items-center gap-1.5">
          <ViewModeSelect viewMode={viewMode} onChange={onChangeViewMode} />
          <ThemeButton onClick={onToday}>오늘</ThemeButton>
        </div>
        {categoryFilter}
      </div>
    </header>
  );
}

/** 화면 선택 드롭다운: 월간 / 주간 / 3일 / 일간 / 목록 (D-022, D-025). 바깥을 누르거나 Esc면 닫힌다. 키보드는 usePopupKeys (#523) */
function ViewModeSelect({ viewMode, onChange }: { viewMode: CalendarViewMode; onChange: (viewMode: CalendarViewMode) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLUListElement>(null);
  const close = useCallback(() => setIsOpen(false), []);
  const { popupProps, closeToTrigger } = usePopupKeys({ isOpen, onClose: close, triggerRef, popupRef });

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <ThemeButton
        ref={triggerRef}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`화면 선택: ${MOBILE_VIEW_MODE_LABEL[viewMode]}`}
        className="text-sm font-bold"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        {MOBILE_VIEW_MODE_LABEL[viewMode]}
        <Icon name="chevronDown" size={14} />
      </ThemeButton>

      {isOpen && (
        <ul
          ref={popupRef}
          {...popupProps}
          role="listbox"
          aria-label="화면 선택"
          className="absolute left-0 top-full z-40 mt-1.5 flex w-32 flex-col gap-0.5 rounded-xl border border-tp-line bg-tp-bg p-1.5 text-tp-text shadow-lg"
        >
          {MOBILE_VIEW_OPTIONS.map((option) => {
            const isSelected = option.mode === viewMode;
            return (
              <li
                key={option.label}
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                onClick={() => {
                  closeToTrigger();
                  onChange(option.mode);
                }}
                className={`cursor-pointer rounded-lg px-3 py-2 text-sm hover:bg-tp-panel ${isSelected ? 'bg-tp-panel font-bold' : 'font-medium'}`}
              >
                {option.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
