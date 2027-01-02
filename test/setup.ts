import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { forgetAccountTicket, keepFirstAccountTicket } from '@utils/api/accountTicket';

import { TEST_TICKET } from './accountTicket';
import { installCsrfCookie, resetCsrfCookie } from './csrfCookie';
import { resetViewport, resizeHeight, resizeListeners, resizeWidth } from './viewport';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetViewport();
  resetCsrfCookie();
});

installCsrfCookie();

// 로그인한 화면처럼 확인표를 가진 채 시작한다. 처음 받는 것을 보는 테스트는 forgetAccountTicket()부터
beforeEach(() => {
  forgetAccountTicket();
  keepFirstAccountTicket(TEST_TICKET);
});

// jsdom에 없는 브라우저 기능
class ResizeObserverStub {
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    ResizeObserverStub.instances.push(this);
  }
  private readonly notifiers: (() => void)[] = [];
  observe(target: Element) {
    const notify = () =>
      this.callback(
        [{ target, contentRect: { height: resizeHeight.current, width: resizeWidth.current } } as unknown as ResizeObserverEntry],
        this as unknown as ResizeObserver
      );
    this.notifiers.push(notify);
    resizeListeners.add(notify);
    notify();
  }
  unobserve() {}
  disconnect() {
    this.notifiers.forEach((notify) => resizeListeners.delete(notify));
  }
  static instances: ResizeObserverStub[] = [];
}
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

// jsdom의 PointerEvent는 clientY·pointerId를 받지 않는다 → MouseEvent 기반으로 대신한다 (끌기 테스트용)
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}
window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
