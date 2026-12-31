import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { NOTICE_FILE, NOTICE_NOW } from '@/test/siteNotice';
import LoginPage from '@components/auth/LoginPage';
import HomeGate from '@components/public/HomeGate';
import { HIDE_MS, NOTICE_CLOSE_KEY } from '@utils/storage/noticeCloseStorage';

import SiteNoticeBand from './SiteNoticeBand';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => '/' }));

const CLOSE = '공지 하루 동안 닫기';
const open = (file: () => ReturnType<typeof json> = () => json(200, NOTICE_FILE)) => {
  const api = mockApi({ 'GET /notice.json': file });
  return {
    api,
    ...renderWithStore(
      <>
        <SiteNoticeBand />
        <main id="main">본문</main>
      </>
    ),
  };
};
const band = () => screen.findByRole('complementary', { name: '공지' });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOTICE_NOW);
});

describe('공지 띠 (D-142 · 공통 규칙 v1.10, #510)', () => {
  it('제목, [자세히]→/notice, 닫기를 보인다. 끼어드는 알림(alert)이 아니다', async () => {
    open();
    const view = within(await band());
    expect(view.getByText(NOTICE_FILE.title)).toBeInTheDocument();
    expect(view.getByRole('link', { name: '자세히 (공지 전체 보기)' })).toHaveAttribute('href', '/notice');
    expect(view.getByRole('button', { name: CLOSE })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Tab 순서: 본문 바로가기 → 자세히 → 닫기, 본문 바로가기를 누르면 본문에 초점', async () => {
    const { user } = open();
    await band();
    await user.tab();
    const skip = screen.getByRole('link', { name: '본문 바로가기' });
    expect(skip).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: /자세히/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: CLOSE })).toHaveFocus();
    await user.click(skip);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it.each([
    ['없음(404)', () => json(404)],
    ['형식이 틀림', () => json(200, { title: '제목만' })],
    ['서버 오류', () => json(500)],
    ['게시 전', () => json(200, { ...NOTICE_FILE, startsAt: '2027-01-05T09:00:00+09:00' })],
    ['게시 끝', () => json(200, { ...NOTICE_FILE, startsAt: '2027-01-01T09:00:00+09:00', endsAt: '2027-01-04T09:30:00+09:00' })],
  ])('공지가 %s 이면 자리도 만들지 않는다', async (_, file) => {
    const { api, container } = open(file);
    await waitFor(() => expect(api.calls('GET /notice.json')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.innerHTML).toBe('<main id="main">본문</main>');
  });

  it('닫으면 띠가 사라지고 본문에 초점, "공지를 닫았어요."를 알린다. 식별값과 시각만 남는다', async () => {
    const { user } = open();
    await band();
    await user.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.queryByRole('complementary', { name: '공지' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('공지를 닫았어요.');
    const saved = JSON.parse(localStorage.getItem(NOTICE_CLOSE_KEY)!);
    expect(Object.keys(saved).sort()).toEqual(['at', 'id']);
  });

  it('다시 열어도 24시간은 보이지 않고, 지나면 다시 보인다', async () => {
    const first = open();
    await band();
    await first.user.click(screen.getByRole('button', { name: CLOSE }));
    first.unmount();

    vi.setSystemTime(NOTICE_NOW.getTime() + HIDE_MS - 60_000);
    const second = open();
    await waitFor(() => expect(second.api.calls('GET /notice.json')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('complementary', { name: '공지' })).not.toBeInTheDocument();
    second.unmount();

    vi.setSystemTime(NOTICE_NOW.getTime() + HIDE_MS + 60_000);
    open();
    expect(await band()).toBeInTheDocument();
  });

  it('24시간 안이어도 본문이 바뀌면 바로 다시 보인다', async () => {
    const first = open();
    await band();
    await first.user.click(screen.getByRole('button', { name: CLOSE }));
    first.unmount();
    open(() => json(200, { ...NOTICE_FILE, body: '바뀐 본문' }));
    expect(await band()).toBeInTheDocument();
  });

  it('저장할 수 없는 브라우저에서도 닫힌다', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    const { user } = open();
    await band();
    await user.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.queryByRole('complementary', { name: '공지' })).not.toBeInTheDocument();
  });
});

describe('공지 띠가 보이는 화면 (v1.10, #510)', () => {
  const guest = {
    'GET /auth/csrf': () => json(204),
    'GET /me': () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요'),
    'GET /notice.json': () => json(200, NOTICE_FILE),
  };

  it('첫 화면: 띠가 있고, 닫아도 아래 링크의 공지로 다시 볼 수 있다', async () => {
    mockApi(guest);
    const { user } = renderWithStore(<HomeGate>달력</HomeGate>);
    await band();
    await user.click(screen.getByRole('button', { name: CLOSE }));
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: '공지' })).toHaveAttribute('href', '/notice');
  });

  it('로그인 화면', async () => {
    mockApi(guest);
    renderWithStore(<LoginPage />);
    expect(await band()).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });
});
