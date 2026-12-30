import { useEffect, type RefObject } from 'react';

import { FOCUSABLE, isShown } from '@utils/dom/returnFocus';

const hasLaterModal = (container: HTMLElement) =>
  Array.from(document.querySelectorAll('[aria-modal="true"]')).some(
    (el) => !container.contains(el) && Boolean(container.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
  );

/**
 * 초점 가두기 (D-117, 06 대화창): 열려 있는 동안 Tab·Shift+Tab이 창 안에서 마지막 ↔ 첫 항목을 바로 돈다.
 * 창 안에 또 다른 모달(aria-modal, 예: 확인 창)이 떠 있으면 그 안에서만 돈다.
 * 이 창 뒤에(문서 순서) 다른 모달이 떠 있으면 그 창에 맡기고 비켜난다 (#504).
 * 처음 초점·Esc·닫힌 뒤 초점 복귀는 부르는 쪽이 정한다.
 */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const container = containerRef.current;
      if (!container) return;
      if (hasLaterModal(container)) return;
      const nested = Array.from(container.querySelectorAll<HTMLElement>('[aria-modal="true"]')).at(-1);
      const scope = nested ?? container;
      const items = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isShown);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = scope.contains(active);
      // 초점만 받는 제목(tabIndex -1)이 첫 항목보다 앞이면 Shift+Tab이 창 밖으로 나간다 (#504)
      const beforeFirst = Boolean(active && first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING);
      if (event.shiftKey && (active === first || !inside || beforeFirst)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [containerRef, enabled]);
}
