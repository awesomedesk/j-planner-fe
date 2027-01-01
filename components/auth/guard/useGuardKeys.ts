import { useLayoutEffect, type RefObject } from 'react';

import { FOCUSABLE, isShown } from '@utils/dom/returnFocus';
import { useLatest } from '@utils/hooks/useLatest';

/**
 * 보호 화면이 떠 있는 동안 키를 이 화면만 받는다 (v1.13). Esc = onEscape, Tab은 카드 안에서 돈다.
 * 가려진 창들도 window에서 Esc·Tab을 먼저 받으려 하므로(캡처 단계), 그보다 일찍 등록한다 —
 * 앱 화면을 그리기 전부터 듣고 있다가 떠 있을 때만 일한다.
 */
export function useGuardKeys(rootRef: RefObject<HTMLElement | null>, onEscape: () => void) {
  const escape = useLatest(onEscape);
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        escape.current();
      }
      if (event.key !== 'Tab') return;
      event.preventDefault();
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isShown);
      if (items.length === 0) return;
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
      items[next].focus();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [rootRef, escape]);
}
