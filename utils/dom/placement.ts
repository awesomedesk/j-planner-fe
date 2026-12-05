/** 화면 위 사각형 (getBoundingClientRect와 같은 기준) */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const POPOVER_GAP = 8;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * 떠 있는 창 자리 — 기준(anchor)을 가리지 않게 (D-017 빠른 추가)
 * 오른쪽 → 왼쪽 → 아래 → 위 순서로 들어가는 곳을 고른다. 좌표는 bounds와 같은 기준.
 */
export const placePopover = (anchor: Rect, bounds: Rect, size: { width: number; height: number }) => {
  const sideTop = clamp(anchor.top, bounds.top, bounds.bottom - size.height);
  if (anchor.right + POPOVER_GAP + size.width <= bounds.right) return { left: anchor.right + POPOVER_GAP, top: sideTop };
  if (anchor.left - POPOVER_GAP - size.width >= bounds.left) return { left: anchor.left - POPOVER_GAP - size.width, top: sideTop };

  const left = clamp(anchor.right - size.width, bounds.left, bounds.right - size.width);
  if (anchor.bottom + POPOVER_GAP + size.height <= bounds.bottom) return { left, top: anchor.bottom + POPOVER_GAP };
  return { left, top: Math.max(anchor.top - POPOVER_GAP - size.height, bounds.top) };
};

const REVEAL_MARGIN = 12;
/**
 * 대상(target)이 보이는 영역(visible) 밖에 있으면 스크롤할 양. 양수면 아래로(scrollTop 증가), 음수면 위로.
 * 예: 모바일 빠른 추가 바텀 시트가 임시 블록을 가리지 않게 (MO-12)
 */
export const revealScrollDelta = (target: Pick<Rect, 'top' | 'bottom'>, visible: Pick<Rect, 'top' | 'bottom'>) => {
  if (target.bottom > visible.bottom) return target.bottom - visible.bottom + REVEAL_MARGIN;
  if (target.top < visible.top) return target.top - visible.top - REVEAL_MARGIN;
  return 0;
};

/**
 * 펼친 내용을 보이게 할 스크롤 양 (#446 D-129). revealScrollDelta와 같지만 내용이 보이는 영역보다 길면
 * 시작 부분이 위에 오는 데까지만 내린다 — 나머지는 사용자가 직접. 이미 다 보이면 0
 */
export const revealStartDelta = (target: Pick<Rect, 'top' | 'bottom'>, visible: Pick<Rect, 'top' | 'bottom'>) => {
  if (target.bottom > visible.bottom) {
    return Math.min(target.bottom - visible.bottom + REVEAL_MARGIN, target.top - visible.top - REVEAL_MARGIN);
  }
  if (target.top < visible.top) return target.top - visible.top - REVEAL_MARGIN;
  return 0;
};

/** 세로로 스크롤하는 가장 가까운 조상 (overflow-y auto/scroll) */
const scrollParentOf = (el: HTMLElement): HTMLElement | null => {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
};

/**
 * 펼친 직후 한 번 부른다: 가까운 스크롤 영역(사이드바 등)을 필요한 만큼만 움직여 el이 보이게 (#446 D-129).
 * 이미 보이면 움직이지 않는다. 스크롤 영역이 없으면 아무것도 하지 않는다
 */
export const revealInScrollParent = (el: HTMLElement) => {
  const scroller = scrollParentOf(el);
  if (!scroller) return;
  const delta = revealStartDelta(el.getBoundingClientRect(), scroller.getBoundingClientRect());
  if (delta) scroller.scrollTop += delta;
};
