import { vi } from 'vitest';

/** 같은 브라우저의 다른 탭 흉내. 보낸 채널을 뺀 모두에게 전한다 */
class FakeChannel extends EventTarget {
  static open = new Set<FakeChannel>();
  constructor(readonly name: string) {
    super();
    FakeChannel.open.add(this);
  }
  postMessage(data: unknown) {
    sent.push(data);
    FakeChannel.open.forEach((other) => {
      if (other !== this && other.name === this.name) setTimeout(() => other.dispatchEvent(new MessageEvent('message', { data })));
    });
  }
  close() {
    FakeChannel.open.delete(this);
  }
}
const sent: unknown[] = [];

/** 탭끼리 알리는 기능이 있는 브라우저로 만든다. 보낸 것과 듣고 있는 수를 볼 수 있다 */
export function installBroadcast() {
  sent.length = 0;
  FakeChannel.open.clear();
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  return { sent, listening: () => FakeChannel.open.size };
}
