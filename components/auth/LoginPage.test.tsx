import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NoticeCenter from '@components/notice/NoticeCenter';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { passEmail, passLoginNotice } from '@utils/auth/handoff';
import { goTo } from '@utils/navigation';

import LoginPage from './LoginPage';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => window.location.pathname + window.location.search }));

const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const NOT_LOGGED_IN = () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요');
const FAILED = '이메일 또는 비밀번호가 맞지 않아요';

const openLogin = (search = '') => {
  window.history.replaceState(null, '', `/login${search}`);
  return renderWithStore(
    <>
      <LoginPage />
      <NoticeCenter />
    </>
  );
};

const fillAndSubmit = async (user: ReturnType<typeof openLogin>['user'], email = 'qa@example.com', password = 'pw-123456789012') => {
  await user.type(await screen.findByRole('textbox', { name: '이메일' }), email);
  await user.type(screen.getByLabelText('비밀번호'), password);
  await user.click(screen.getByRole('button', { name: '로그인' }));
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  sessionStorage.clear();
});
afterEach(() => window.history.replaceState(null, '', '/'));

describe('로그인 화면 /login (US-34, D-072)', () => {
  it('카드: J의 계획 · 구글로 계속하기 · 이메일 · 비밀번호(보기) · 로그인 · 비밀번호 찾기 · 가입하기 · 약관', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin();
    expect(await screen.findByRole('heading', { name: 'J의 계획' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '구글로 계속하기' })).toBeInTheDocument();
    expect(screen.getByText('또는')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '이메일' })).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('비밀번호')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('비밀번호')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: '로그인' })).toBeInTheDocument();
    for (const name of ['이용약관', '개인정보처리방침']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    for (const name of ['비밀번호 찾기', '가입하기']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
  });

  it('비밀번호 보기 버튼으로 글자를 보였다 숨긴다', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    const { user } = openLogin();
    const toggle = await screen.findByRole('button', { name: '비밀번호 보기' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(screen.getByLabelText('비밀번호')).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(screen.getByLabelText('비밀번호')).toHaveAttribute('type', 'password');
  });

  it.each(['이용약관', '개인정보처리방침'])(
    '점선 자리 "%s"는 눌러도 오류 없이 "준비 중이에요" (D-008 방식)',
    async (name) => {
      const api = mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
      const { user } = openLogin();
      await user.click(await screen.findByRole('button', { name }));
      expect(await screen.findByRole('status')).toHaveTextContent('준비 중이에요');
      expect(api.all().map((r) => r.key).filter((key) => key !== 'GET /notice.json')).toEqual(['GET /auth/csrf', 'GET /me']); // 공지 파일은 화면을 열 때 받는다 (#510)
      expect(goTo).not.toHaveBeenCalled();
    }
  );

  it('로그인 성공 → POST /auth/login {email, password} → ?next= 화면으로', async () => {
    const api = mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => json(200, ME) });
    const { user } = openLogin('?next=%2F%3Fview%3Dweek');
    await fillAndSubmit(user);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/?view=week'));
    expect(api.calls('POST /auth/login')[0].body).toEqual({ email: 'qa@example.com', password: 'pw-123456789012' });
    expect(api.calls('POST /auth/login')[0].headers['x-xsrf-token']).toBe('test-csrf');
  });

  it('휴면에서 복원됐으면(restored: true) 갈 화면에 restored=1을 붙여 안내하게 한다 (US-38)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => json(200, { ...ME, restored: true }) });
    const { user } = openLogin('?next=%2F%3Fview%3Dweek');
    await fillAndSubmit(user);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/?view=week&restored=1'));
  });

  it('?next=가 바깥 주소면 무시하고 달력(/)으로', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => json(200, ME) });
    const { user } = openLogin('?next=https%3A%2F%2Fevil.example.com');
    await fillAndSubmit(user);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/'));
  });

  it('Enter로도 로그인한다', async () => {
    const api = mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => json(200, ME) });
    const { user } = openLogin();
    await user.type(await screen.findByRole('textbox', { name: '이메일' }), 'qa@example.com');
    await user.type(screen.getByLabelText('비밀번호'), 'pw{Enter}');
    await waitFor(() => expect(api.calls('POST /auth/login')).toHaveLength(1));
  });

  it('실패하면 BE 문구 한 줄, 화면은 그대로 (입력값 유지)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => problem(401, 'UNAUTHENTICATED', FAILED) });
    const { user } = openLogin();
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.getByRole('textbox', { name: '이메일' })).toHaveValue('qa@example.com');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('정지 계정 403은 BE 문구 그대로', async () => {
    mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': NOT_LOGGED_IN,
      'POST /auth/login': () => problem(403, 'ACCOUNT_SUSPENDED', '이용이 제한된 계정이에요.'),
    });
    const { user } = openLogin();
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('이용이 제한된 계정이에요.');
  });

  it('늦추기(429) 중: 같은 문구 + "n초 뒤에 다시 시도할 수 있어요", 그동안 [로그인] 잠금 (Retry-After)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': NOT_LOGGED_IN,
      'POST /auth/login': () => ({ ...problem(429, 'TOO_MANY_REQUESTS', FAILED), headers: { 'Retry-After': '3' } }),
    });
    const { user } = openLogin();
    await fillAndSubmit(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(FAILED);
    expect(alert).toHaveTextContent('3초 뒤에 다시 시도할 수 있어요');
    expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();

    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('alert')).toHaveTextContent('2초 뒤에 다시 시도할 수 있어요');

    await act(async () => vi.advanceTimersByTime(1000));
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled();
    expect(screen.getByRole('alert')).not.toHaveTextContent('초 뒤에');
  });

  it('보내는 중에는 [로그인] 잠금 → 두 번 눌러도 요청 한 번', async () => {
    let finish: (value: ReturnType<typeof json>) => void = () => {};
    const api = mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': NOT_LOGGED_IN,
      'POST /auth/login': () => new Promise((resolve) => (finish = resolve)),
    });
    const { user } = openLogin();
    await fillAndSubmit(user);
    expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '로그인' }));
    expect(api.calls('POST /auth/login')).toHaveLength(1);
    await act(async () => finish(json(200, ME)));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/'));
  });

  it('이미 로그인했는데 /login에 오면 달력(/)으로', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': () => json(200, ME) });
    openLogin('?next=%2F%3Fview%3Dday');
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('button', { name: '로그인' })).not.toBeInTheDocument();
  });
});

describe('로그인 화면 — 가입·비밀번호 찾기 연결 (US-33·35, D-079 · SITE-05a)', () => {
  const notSignedIn = () => mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });

  it("'가입하기'는 점선 해제 → /signup 링크", async () => {
    notSignedIn();
    openLogin();
    expect(await screen.findByRole('link', { name: '가입하기' })).toHaveAttribute('href', '/signup');
  });

  it("'비밀번호 찾기' → /password/forgot, 입력한 이메일은 주소가 아니라 sessionStorage로 넘긴다", async () => {
    notSignedIn();
    const { user } = openLogin();
    await user.type(await screen.findByRole('textbox', { name: '이메일' }), 'qa@example.com');
    const link = screen.getByRole('link', { name: '비밀번호 찾기' });
    expect(link).toHaveAttribute('href', '/password/forgot');
    link.addEventListener('click', (e) => e.preventDefault());
    await user.click(link);
    expect(sessionStorage.getItem('jp.auth.email')).toBe('qa@example.com');
    expect(link.getAttribute('href')).not.toContain('qa');
  });

  it('[구글로 계속하기]는 점선 해제 → 브라우저 이동 /api/v1/auth/google ("준비 중이에요" 없음, US-36 · D-083)', async () => {
    notSignedIn();
    const { user } = openLogin();
    await user.click(await screen.findByRole('button', { name: '구글로 계속하기' }));
    expect(goTo).toHaveBeenCalledWith('/api/v1/auth/google');
    expect(screen.queryByText('준비 중이에요')).not.toBeInTheDocument();
  });

  it('[구글로 계속하기]는 구글 가이드 모양 — 공식 G 로고(읽지 않음)와 문구 (US-39 AC1, #340 ③)', async () => {
    notSignedIn();
    openLogin();
    const button = await screen.findByRole('button', { name: '구글로 계속하기' });
    const logo = button.querySelector('svg[data-google-logo]');
    expect(logo).not.toBeNull();
    expect(logo).toHaveAttribute('aria-hidden', 'true');
  });

  it('[구글로 계속하기]는 ?next=(사이트 안 경로)를 그대로 넘긴다 (D-082 6)', async () => {
    notSignedIn();
    const { user } = openLogin('?next=%2F%3Fview%3Dday');
    await user.click(await screen.findByRole('button', { name: '구글로 계속하기' }));
    expect(goTo).toHaveBeenCalledWith('/api/v1/auth/google?next=%2F%3Fview%3Dday');
  });

  it.each([
    ['verified', '인증이 끝났어요. 로그인해 주세요'],
    ['passwordReset', '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요'],
    ['emailChanged', '이메일을 바꿨어요. 새 이메일로 로그인해 주세요'],
    ['accountDeleted', '탈퇴가 끝났어요. 이용해 주셔서 고마워요.'],
  ] as const)('다른 화면에서 넘어오면(%s) 카드 위 초록 안내 한 줄, 한 번만 보인다', async (kind, text) => {
    notSignedIn();
    passLoginNotice(kind);
    openLogin();
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem('jp.auth.loginNotice')).toBeNull());
  });

  it('안내가 없으면 초록 줄도 없다', async () => {
    notSignedIn();
    openLogin();
    await screen.findByRole('heading', { name: 'J의 계획' });
    expect(screen.queryByText(/인증이 끝났어요|비밀번호를 바꿨어요/)).not.toBeInTheDocument();
  });

  it('가입 화면 [로그인]에서 넘긴 이메일을 채워서 연다', async () => {
    notSignedIn();
    passEmail('qa@example.com');
    openLogin();
    expect(await screen.findByRole('textbox', { name: '이메일' })).toHaveValue('qa@example.com');
    await waitFor(() => expect(sessionStorage.getItem('jp.auth.email')).toBeNull());
  });
});

describe('로그인 화면 — 구글 결과 안내 (US-36, D-082 · 06 SITE-05a)', () => {
  it.each([
    ['GOOGLE_FAILED', '구글 로그인을 마치지 못했어요. 다시 시도해 주세요.'],
    ['ACCOUNT_SUSPENDED', '이용이 제한된 계정이에요.'],
  ])('?error=%s → 카드 오류 줄 "%s"', async (code, text) => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin(`?error=${code}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('?error=GOOGLE_EMAIL_ACCOUNT_EXISTS → 안내 + [비밀번호 찾기]', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin('?error=GOOGLE_EMAIL_ACCOUNT_EXISTS');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이 이메일로 가입한 계정이 있어요. 이메일로 로그인한 뒤 내 계정에서 구글을 연결해 주세요.'
    );
    const links = screen.getAllByRole('link', { name: '비밀번호 찾기' });
    expect(links.every((a) => a.getAttribute('href') === '/password/forgot')).toBe(true);
    expect(links).toHaveLength(2); // 안내 줄 + 카드 아래 링크
  });

  it('안내를 읽은 뒤 주소창에서 error만 지우고 next는 남긴다 (새로고침하면 다시 안 뜸, 제가 정한 부분)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin('?error=GOOGLE_FAILED&next=%2F%3Fview%3Dday');
    await screen.findByRole('alert');
    expect(window.location.search).toBe('?next=%2F%3Fview%3Dday');
  });

  it('error가 없으면 안내 줄도 없다', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin();
    await screen.findByRole('textbox', { name: '이메일' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('로그인 화면 [홈으로] (D-106, #360 · 06 SITE-05a)', () => {
  it('서비스명 위에 [홈으로] → / (직접 진입)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin();
    const home = await screen.findByRole('link', { name: '홈으로' });
    expect(home).toHaveAttribute('href', '/');
    // 서비스명보다 앞(위)에 있다
    const title = screen.getByRole('heading', { name: 'J의 계획' });
    expect(home.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('?next=가 있어도 [홈으로]는 / 고정 (next·history.back 안 씀)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openLogin('?next=%2Fme');
    expect(await screen.findByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
  });

  it('입력 중에 [홈으로]를 눌러도 로그인 요청을 보내지 않는다', async () => {
    const api = mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN, 'POST /auth/login': () => json(204) });
    const { user } = openLogin();
    await user.type(await screen.findByRole('textbox', { name: '이메일' }), 'qa@example.com');
    await user.type(screen.getByLabelText('비밀번호'), 'pw-123456789012');
    await user.click(screen.getByRole('link', { name: '홈으로' }));
    expect(api.calls('POST /auth/login')).toHaveLength(0);
  });
});
