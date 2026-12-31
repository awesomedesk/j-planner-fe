import type { SiteNotice } from '@utils/siteNotice/siteNotice';

/** 테스트용 공지 (지어낸 문구 — 이 저장소는 공개라 실제 안내 문구를 옮기지 않는다, #510) */
export const NOTICE_FILE = {
  title: '테스트 공지 제목',
  body: '첫 줄이에요.\n\n<b>굵게</b> https://example.com',
  startsAt: '2027-01-04T09:00:00+09:00',
  endsAt: '2027-01-10T09:00:00+09:00',
};

/** 게시 중인 때 */
export const NOTICE_NOW = new Date('2027-01-04T10:00:00+09:00');

export const siteNotice = (over: Partial<SiteNotice> = {}): SiteNotice => ({
  id: 'test-id',
  title: NOTICE_FILE.title,
  body: NOTICE_FILE.body,
  startsAt: Date.parse(NOTICE_FILE.startsAt),
  endsAt: Date.parse(NOTICE_FILE.endsAt),
  ...over,
});
