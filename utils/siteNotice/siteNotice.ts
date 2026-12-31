/**
 * 홈페이지 공지 파일 (D-142, #510)
 * 앞단 프록시가 같은 주소의 `/notice.json`으로 보낸다. BE가 꺼져 있어도 보인다.
 *
 * ```json
 * { "title": "제목", "body": "본문\n둘째 줄", "startsAt": "2027-01-04T09:00:00+09:00", "endsAt": "2027-01-10T09:00:00+09:00" }
 * ```
 * - UTF-8 JSON, 파일 전체 20,000자까지. title 80자·한 줄, body 3,000자·줄바꿈은 \n. 둘 다 글자로만 보여준다 (HTML·링크 변환 없음)
 * - startsAt·endsAt은 시간대(+09:00 또는 Z)까지. endsAt은 없거나 null이면 내릴 때까지
 * - 공지가 없으면 404. 약속과 다르면 읽지 못한 것으로 보고 띠를 띄우지 않는다
 */
export const NOTICE_URL = '/notice.json';
export const TITLE_MAX = 80;
export const BODY_MAX = 3_000;
export const FILE_MAX = 20_000;
/** 이보다 늦으면 기다리지 않는다 */
export const NOTICE_TIMEOUT_MS = 5_000;

export interface SiteNotice {
  /** 제목·본문에서 만든 식별값. 문구가 바뀌면 달라진다 */
  id: string;
  title: string;
  body: string;
  /** 게시 시작 (ms) */
  startsAt: number;
  /** 게시 종료 (ms). null이면 내릴 때까지 */
  endsAt: number | null;
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const toTime = (value: unknown) => (typeof value === 'string' && DATE_TIME.test(value) ? Date.parse(value) : NaN);

/** 짧은 식별값 (FNV-1a 32비트 둘 — 문구를 되돌릴 수 없고, 보안 용도가 아니다) */
const hash = (text: string, seed: number) => {
  let value = seed;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  return (value >>> 0).toString(36);
};
const idOf = (title: string, body: string) => {
  const text = JSON.stringify([title, body]);
  return hash(text, 0x811c9dc5) + hash(text, 0x9e3779b9);
};

/** 파일 내용 → 공지. 약속과 다르면 null */
export const parseNotice = (text: string): SiteNotice | null => {
  if (text.length > FILE_MAX) return null;
  let file: Record<string, unknown> | null;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (typeof file?.title !== 'string' || typeof file.body !== 'string') return null;
  const title = file.title.trim().replace(/\s+/g, ' ');
  const body = file.body.trim();
  if (!title || title.length > TITLE_MAX || !body || body.length > BODY_MAX) return null;

  const startsAt = toTime(file.startsAt);
  const endsAt = file.endsAt === undefined || file.endsAt === null ? null : toTime(file.endsAt);
  if (Number.isNaN(startsAt) || (endsAt !== null && !(endsAt > startsAt))) return null;
  return { id: idOf(title, body), title, body, startsAt, endsAt };
};

/** 지금 게시 중인지 */
export const isPosted = (notice: SiteNotice, now: number) => now >= notice.startsAt && (notice.endsAt === null || now < notice.endsAt);

/** 공지 파일을 받는다. 없으면(404) null, 못 받거나 형식이 틀리면 오류 */
export const loadNoticeFile = async (): Promise<SiteNotice | null> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOTICE_TIMEOUT_MS);
  try {
    const response = await fetch(NOTICE_URL, { cache: 'no-store', credentials: 'omit', signal: controller.signal });
    if (response.status === 404) return null;
    const notice = response.ok ? parseNotice(await response.text()) : null;
    if (!notice) throw new Error('notice file unavailable');
    return notice;
  } finally {
    clearTimeout(timer);
  }
};
