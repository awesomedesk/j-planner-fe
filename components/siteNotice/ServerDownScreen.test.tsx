import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { NOTICE_FILE, NOTICE_NOW } from '@/test/siteNotice';
import RequireLogin from '@components/auth/RequireLogin';
import HomeGate from '@components/public/HomeGate';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => '/' }));

const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const DOWN = '서버에 연결할 수 없어요';
const MAINTENANCE = '지금은 점검 중이에요';
const maintenance = (retryAfter?: string): MockResponse => ({
  ...problem(503, 'MAINTENANCE', '점검 중'),
  headers: retryAfter ? { 'Retry-After': retryAfter } : undefined,
});

const openHome = (csrf: () => MockResponse | Promise<MockResponse>, notice = () => json(404)) => {
  mockApi({ 'GET /auth/csrf': csrf, 'GET /me': () => json(200, ME), 'GET /notice.json': notice });
  return renderWithStore(
    <HomeGate>
      <RequireLogin>
        <p>달력 화면</p>
      </RequireLogin>
    </HomeGate>
  );
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOTICE_NOW);
});

describe('연결 안내와 점검 중 (D-142 · v1.10, #510)', () => {
  it('서버에 닿지 않으면 연결 안내 + 아래 링크 (공지가 없으면 공지 링크도 없음)', async () => {
    openHome(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(await screen.findByRole('heading', { level: 1, name: DOWN })).toBeInTheDocument();
    expect(screen.getByText('잠시 후 다시 시도하세요.')).toBeInTheDocument();
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: '문의' })).toHaveAttribute('href', '/contact');
    expect(footer.getByText('이용약관')).toBeInTheDocument();
    expect(footer.getByText('개인정보처리방침')).toBeInTheDocument();
    expect(footer.queryByRole('link', { name: '공지' })).not.toBeInTheDocument();
  });

  it('공지가 있으면 띠와 아래 공지 링크', async () => {
    openHome(() => json(502), () => json(200, NOTICE_FILE));
    expect(await screen.findByRole('complementary', { name: '공지' })).toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: '공지' })).toHaveAttribute('href', '/notice');
  });

  it('503 MAINTENANCE면 점검 중 + 끝나는 시각 (GMT → 현지 시각)', async () => {
    openHome(() => maintenance('Mon, 04 Jan 2027 21:00:00 GMT'));
    expect(await screen.findByRole('heading', { level: 1, name: MAINTENANCE })).toBeInTheDocument();
    expect(screen.getByText('점검이 끝난 뒤 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('1월 5일 (화) 오전 6:00')).toHaveAttribute('datetime', '2027-01-04T21:00:00.000Z');
    expect(screen.queryByText(DOWN)).not.toBeInTheDocument();
  });

  it.each([
    ['없음', undefined],
    ['지남', 'Mon, 04 Jan 2027 00:00:00 GMT'],
    ['초 단위', '3600'],
    ['날짜 형식이 아님', '2027-01-05T06:00:00'],
  ])('끝나는 시각이 %s 이면 숨긴다', async (_, header) => {
    openHome(() => maintenance(header));
    await screen.findByRole('heading', { name: MAINTENANCE });
    expect(screen.queryByText(/끝나는 시각/)).not.toBeInTheDocument();
  });

  it('[다시 시도]를 누르는 동안 카드가 남고, 그대로면 결과를 알린다. 상태가 바뀌면 그 화면으로', async () => {
    const answers: ((value: MockResponse) => void)[] = [];
    const { user } = openHome(() => new Promise((resolve) => answers.push(resolve)));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0](json(502));
    await screen.findByRole('heading', { name: DOWN });

    const retry = screen.getByRole('button', { name: '다시 시도' });
    await user.click(retry);
    await user.click(retry); // 확인 중에 또 눌러도 요청은 한 번
    expect(answers).toHaveLength(2);
    expect(screen.getByRole('heading', { name: DOWN })).toBeInTheDocument();
    expect(retry).toHaveFocus();
    expect(screen.queryByText('다시 확인했어요.')).not.toBeInTheDocument();
    answers[1](maintenance());
    expect(await screen.findByRole('heading', { name: MAINTENANCE })).toBeInTheDocument();
    expect(screen.getByText('다시 확인했어요.')).toBeInTheDocument();
    expect(retry).toHaveFocus();

    await user.click(retry);
    answers[2](json(204));
    expect(await screen.findByText('달력 화면')).toBeInTheDocument();
  });
});
