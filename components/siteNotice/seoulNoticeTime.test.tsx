import { screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { NOTICE_FILE } from '@/test/siteNotice';

import ServerDownScreen from './ServerDownScreen';
import SiteNoticePage from './SiteNoticePage';

/** 안내의 날짜와 시각은 기기 시간대와 상관없이 한국 시간 (D-165, #549) */
const SAVED_TZ = process.env.TZ;
describe.each(['America/New_York', 'Asia/Seoul', 'Pacific/Kiritimati'])('기기 시간대 %s', (zone) => {
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    process.env.TZ = SAVED_TZ;
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2027-01-04T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ['한국 자정 직전', '2027-01-04T14:59:00Z', '1월 4일 (월) 오후 11:59'],
    ['한국 자정', '2027-01-04T15:00:00Z', '1월 5일 (화) 오전 12:00'],
    ['한국 아침', '2027-01-04T21:00:00Z', '1월 5일 (화) 오전 6:00'],
  ])('점검이 끝나는 시각: %s', (_, at, shown) => {
    mockApi({ 'GET /notice.json': () => json(404) });
    renderWithStore(<ServerDownScreen error={{ code: 'MAINTENANCE', retryAt: Date.parse(at) }} isRetrying={false} onRetry={() => undefined} />);
    expect(screen.getByText(shown)).toHaveAttribute('datetime', new Date(at).toISOString());
  });

  it('공지의 게시일', async () => {
    mockApi({ 'GET /notice.json': () => json(200, { ...NOTICE_FILE, startsAt: '2027-01-04T00:10:00+09:00' }) });
    renderWithStore(<SiteNoticePage />);
    expect(await screen.findByText('2027년 1월 4일')).toHaveAttribute('datetime', '2027-01-04');
  });

  it('구글 연결일', async () => {
    // 날짜 모양은 모듈을 읽을 때 만들어지므로 이 시간대에서 다시 읽는다
    vi.resetModules();
    const { formatLinkedDate } = await import('@components/account/utils/accountRules');
    expect(formatLinkedDate('2027-01-04T00:10:00')).toBe('2027. 1. 4.');
    expect(formatLinkedDate('2027-01-04T23:50:00')).toBe('2027. 1. 4.');
  });
});
