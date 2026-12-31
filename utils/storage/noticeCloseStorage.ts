/**
 * 공지 띠를 닫은 기억 (D-142, #510): 공지 식별값과 닫은 시각만 이 브라우저에 남긴다. 회원 정보는 넣지 않는다.
 * localStorage를 쓰는 파일은 이것과 lastViewStorage뿐이다 (test/security/staticBans.test.ts).
 * 막힌 브라우저에서는 조용히 건너뛴다 (그 화면을 떠날 때까지만 닫혀 있다).
 */
export const NOTICE_CLOSE_KEY = 'jp.noticeClosed';
export const HIDE_MS = 24 * 60 * 60 * 1000;
/** 화면의 '지금'은 1분마다 바뀌어서 닫은 시각보다 조금 늦을 수 있다 */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

export interface NoticeClose {
  id: string;
  /** 닫은 시각 (ms) */
  at: number;
}

export const saveNoticeClose = ({ id, at }: NoticeClose) => {
  try {
    window.localStorage.setItem(NOTICE_CLOSE_KEY, JSON.stringify({ id, at }));
  } catch {
    // 저장소를 못 써도 닫기는 된다
  }
};

export const loadNoticeClose = (): NoticeClose | null => {
  try {
    const value = JSON.parse(window.localStorage.getItem(NOTICE_CLOSE_KEY) ?? 'null');
    return typeof value?.id === 'string' && typeof value.at === 'number' ? { id: value.id, at: value.at } : null;
  } catch {
    return null;
  }
};

/** 같은 공지를 닫은 지 24시간이 안 됐는지 */
export const isHidden = (close: NoticeClose | null, id: string, now: number) =>
  close !== null && close.id === id && now - close.at < HIDE_MS && now - close.at > -CLOCK_SLACK_MS;
