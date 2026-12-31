"use client";

import { useCallback, useRef, useState } from 'react';

import Icon from '@components/icons/LineIcon';
import { usePopupKeys } from '@utils/hooks/usePopupKeys';

import { ADD_MENU_ITEMS, type AddTarget } from './addMenuItems';

interface MobileAddMenuProps {
  onSelect: (target: AddTarget) => void;
  /** 있으면 + 가 메뉴 없이 바로 이 동작 (예: 메모 탭의 새 메모, D-055) */
  directAdd?: { label: string; onAdd: () => void } | null;
  className?: string;
}

/**
 * MobileAddMenu - 모바일 오른쪽 아래 + 버튼 → 추가 선택 (MO-07, D-021)
 * + 버튼이 ×로 바뀌고 일정 / Todo / D-Day 선택지가 위로 펼쳐진다. 바깥을 누르면 닫힌다. 화살표·Esc 등 키보드는 usePopupKeys (#523).
 * 탭에 따라 + 가 바로 한 가지 동작을 할 수 있다 (directAdd, D-055 메모 탭)
 */
export default function MobileAddMenu({ onSelect, directAdd, className = '' }: MobileAddMenuProps) {
  const [isOpen, setIsOpen] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setIsOpen(false), []);
  const { popupProps, closeToTrigger } = usePopupKeys({ isOpen, onClose: close, triggerRef, popupRef });

  return (
    <div className={className}>
      {isOpen && <div className="fixed inset-0 z-20 bg-black/45" aria-hidden="true" onClick={closeToTrigger} />}

      <div className="fixed bottom-5 right-4 z-20 flex flex-col items-end gap-3">
        {isOpen && (
          <div ref={popupRef} {...popupProps} role="menu" aria-label="추가할 항목" className="flex flex-col items-end gap-3">
            {ADD_MENU_ITEMS.map((item) => (
              <div key={item.target} className={`flex items-center gap-2.5 ${item.enabled ? '' : 'opacity-50'}`}>
                <span className="rounded-lg white-area bg-white px-2.5 py-1.5 text-[13px] font-bold text-ink shadow-[0_2px_8px_rgba(0,0,0,0.15)]" aria-hidden="true">
                  {item.label}
                </span>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label={`${item.label} 추가`}
                  disabled={!item.enabled}
                  onClick={() => {
                    closeToTrigger();
                    onSelect(item.target);
                  }}
                  className="inline-flex h-[46px] w-[46px] items-center justify-center rounded-full bg-tp-secondary text-tp-on-secondary shadow-[0_2px_8px_rgba(0,0,0,0.2)] disabled:cursor-not-allowed"
                >
                  <Icon name={item.icon} size={20} />
                </button>
              </div>
            ))}
          </div>
        )}
        <button
          ref={triggerRef}
          type="button"
          aria-label={directAdd ? directAdd.label : isOpen ? '추가 닫기' : '추가'}
          aria-haspopup={directAdd ? undefined : 'menu'}
          aria-expanded={directAdd ? undefined : isOpen}
          onClick={() => (directAdd ? directAdd.onAdd() : setIsOpen((prev) => !prev))}
          className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-tp-primary text-tp-on-primary shadow-[0_6px_16px_rgba(0,0,0,0.25)]"
        >
          <Icon name={isOpen ? 'close' : 'plus'} size={24} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
