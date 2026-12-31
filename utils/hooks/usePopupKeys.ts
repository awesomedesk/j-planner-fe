import { useCallback, useEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';

interface PopupKeysOptions {
  isOpen: boolean;
  onClose: () => void;
  /** 목록을 여는 버튼. 고르거나 Esc로 닫으면 초점이 여기로 돌아온다 */
  triggerRef: RefObject<HTMLElement | null>;
  /** 항목은 role="option" 또는 role="menuitem"이고 tabIndex={-1} */
  popupRef: RefObject<HTMLElement | null>;
}

const ITEMS = '[role="option"], [role="menuitem"]:not(:disabled)';

/**
 * 버튼으로 여는 목록(listbox)·메뉴(menu)의 키보드 동작 (US-44, #523)
 * - 열면 고른 항목(없으면 첫 항목)으로 초점, ↑·↓(메뉴는 끝에서 처음으로 돈다)·Home·End로 옮긴다
 * - Enter·Space는 초점 있는 항목을 누른다. Esc는 고르지 않고 닫는다. Tab으로 나가면 닫힌다
 * - 고를 때는 `closeToTrigger()`를 먼저 부른다 — 이어서 뜨는 창이 닫힌 뒤 돌아올 곳도 이 버튼이 된다
 */
export function usePopupKeys({ isOpen, onClose, triggerRef, popupRef }: PopupKeysOptions) {
  const isTabbing = useRef(false);

  const closeToTrigger = useCallback(() => {
    onClose();
    triggerRef.current?.focus({ preventScroll: true });
  }, [onClose, triggerRef]);

  useEffect(() => {
    if (!isOpen) return;
    isTabbing.current = false;
    const popup = popupRef.current;
    const first = popup?.querySelector<HTMLElement>('[aria-selected="true"]') ?? popup?.querySelector<HTMLElement>(ITEMS);
    first?.focus({ preventScroll: true });
  }, [isOpen, popupRef]);

  // 초점이 목록 밖에 있어도 Esc로 닫히고, 이 목록만 닫는다
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeToTrigger();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, closeToTrigger]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    isTabbing.current = event.key === 'Tab';
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEMS));
    const index = items.indexOf(document.activeElement as HTMLElement);
    const loops = event.currentTarget.getAttribute('role') === 'menu';
    const last = items.length - 1;
    const target = {
      ArrowDown: index === last && loops ? 0 : Math.min(index + 1, last),
      ArrowUp: index === 0 && loops ? last : Math.max(index - 1, 0),
      Home: 0,
      End: last,
    }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      items[target]?.focus();
    } else if ((event.key === 'Enter' || event.key === ' ') && !(event.target instanceof HTMLButtonElement)) {
      // 버튼이 아닌 항목(<li>)은 브라우저가 눌러 주지 않는다
      event.preventDefault();
      items[index]?.click();
    }
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (event.currentTarget.contains(next)) return;
    // 마우스로 여는 버튼을 누른 것이면 그 버튼이 닫는다
    if (isTabbing.current || (next && next !== triggerRef.current)) onClose();
  };

  return { popupProps: { onKeyDown, onBlur }, closeToTrigger };
}
