/**
 * 창을 닫은 뒤 초점이 돌아갈 자리 (US-44, #509)
 * - 연 버튼·항목이 남아 있으면 그대로 그 자리
 * - 없어졌으면(메뉴가 닫힘, 삭제, 다른 날로 옮김) 같은 묶음의 다음 → 앞 항목, 없으면 바깥 묶음 순서로 가까운 자리, 끝까지 없으면 본문(main)
 * - 저장·삭제 뒤 목록을 다시 받으며 항목이 늦게 없어지는 것도 잠시 지켜본다. 사용자가 초점을 옮기거나 누르면 그만둔다
 */
export interface FocusSpot {
  el: HTMLElement;
  /** 열 때의 자리: 안쪽부터 바깥으로 (부모, 그 부모의 몇 번째 자식) */
  path: { parent: HTMLElement; index: number }[];
}

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 폭에 따라 숨긴 것(display: none)은 뺀다. checkVisibility가 없는 브라우저는 모두 보이는 것으로 */
export const isShown = (el: Element) => el.checkVisibility?.() ?? true;

/** 목록을 다시 받는 시간(API 제한 10초)보다 조금 길게 */
const WATCH_MS = 12_000;

const spotOf = (el: HTMLElement): FocusSpot => {
  const path: FocusSpot['path'] = [];
  for (let node = el; node.parentElement && node.parentElement !== document.body; node = node.parentElement) {
    path.push({ parent: node.parentElement, index: Array.prototype.indexOf.call(node.parentElement.children, node) });
  }
  return { el, path };
};

/**
 * 마지막으로 누른 버튼·링크. 메뉴 항목은 창이 뜨기 전에 사라지고, Safari는 버튼을 눌러도 초점을 주지 않아서
 * 창이 열릴 때 document.activeElement만으로는 연 곳을 알 수 없다
 */
let lastPressed: FocusSpot | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (event) => {
      const pressed = event.target instanceof Element ? event.target.closest<HTMLElement>('button, a[href]') : null;
      lastPressed = pressed && spotOf(pressed);
    },
    true
  );
}

/** 지금 초점 자리 (창을 열 때 기억한다) */
export const currentFocusSpot = (): FocusSpot | null => {
  const active = document.activeElement;
  // 초점이 없거나, 누른 버튼을 감싼 묶음에만 있으면(Safari) 누른 버튼을 연 곳으로 본다
  const isVague = !(active instanceof HTMLElement) || active === document.body || lastPressed?.path.some(({ parent }) => parent === active);
  return isVague ? lastPressed : spotOf(active);
};

const canFocus = (el: HTMLElement) => el.isConnected && isShown(el) && !el.matches(':disabled');

/** 묶음 안의 첫 자리. 연 것과 같은 종류(버튼이면 버튼)를 먼저 — 다른 Todo의 완료 칸에 초점이 가지 않게 */
const firstFocusable = (root: Element | undefined, tagName: string): HTMLElement | null => {
  if (!root) return null;
  const items = [root, ...root.querySelectorAll(FOCUSABLE)].filter((el): el is HTMLElement => el instanceof HTMLElement && el.matches(FOCUSABLE) && isShown(el));
  return items.find((el) => el.tagName === tagName) ?? items[0] ?? null;
};

const nearest = ({ el, path }: FocusSpot): HTMLElement | null => {
  for (const { parent, index } of path) {
    if (!parent.isConnected || !isShown(parent)) continue;
    // 본문까지 품은 바깥 묶음이면 더 가까운 자리가 없는 것 → 머리의 엉뚱한 버튼 대신 본문으로
    if (parent.querySelector('main')) break;
    const children = Array.from(parent.children);
    const candidates = [children[index], ...children.slice(0, index).reverse(), ...children.slice(index + 1)];
    for (const child of candidates) {
      const found = firstFocusable(child, el.tagName);
      if (found) return found;
    }
  }
  return document.querySelector('main');
};

const focusOn = (el: HTMLElement) => {
  if (!el.matches(FOCUSABLE) && !el.hasAttribute('tabindex')) {
    // 본문은 잠깐만 초점을 받게 한다 (빈 곳을 누를 때마다 본문에 초점이 가지 않게)
    el.setAttribute('tabindex', '-1');
    el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
  }
  el.focus();
};

/** 본문으로 초점을 옮긴다 (본문 바로가기, 눌렀던 것이 없어졌을 때) */
export const focusMain = () => {
  const main = document.querySelector('main');
  if (main) focusOn(main);
};

let stopWatching: (() => void) | null = null;
export const stopReturningFocus = () => stopWatching?.();

/**
 * 눌렀던 것이 화면과 함께 없어졌을 때 새 화면의 본문으로 (본문이 늦게 나와도 잠시 기다린다).
 * 새 화면이 초점을 준 자리가 있거나, 기다리는 사이 사용자가 초점을 옮기거나 누르면 그만둔다
 */
export const focusMainWhenShown = () => {
  if (document.activeElement && document.activeElement !== document.body) return;
  returnFocus({ el: document.createElement('button'), path: [] });
};

export const returnFocus = (spot: FocusSpot | null) => {
  stopReturningFocus();
  if (!spot) return;
  let current = spot;

  const settle = () => {
    const target = canFocus(current.el) ? current.el : nearest(current);
    if (!target) return;
    if (target !== current.el) current = spotOf(target);
    focusOn(target);
  };
  settle();

  const observer = new MutationObserver(() => {
    if (document.activeElement === null || document.activeElement === document.body) settle();
  });
  const onFocusIn = (event: FocusEvent) => {
    if (event.target !== current.el) stop();
  };
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('pointerdown', stop, true);
    if (stopWatching === stop) stopWatching = null;
  };
  const timer = window.setTimeout(stop, WATCH_MS);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('pointerdown', stop, true);
  stopWatching = stop;
};
