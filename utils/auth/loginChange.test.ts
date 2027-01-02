import { beforeEach, describe, expect, it, vi } from 'vitest';

import { installBroadcast } from '@/test/broadcast';
import { json, mockApi, problem } from '@/test/mockApi';
import { authApi, meApi } from '@utils/api';
import { startGoogleLogin } from '@utils/auth/googleLogin';

import { announceGoogleLogin, announceLoginChange, forgetGoogleLogin, onLoginChange } from './loginChange';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => '/' }));

const ME = { email: 'qa@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const wait = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("다른 탭에 '로그인이 바뀜' 알리기 (US-44, D-180, #539)", () => {
  let tabs: ReturnType<typeof installBroadcast>;
  beforeEach(() => {
    window.sessionStorage.clear();
    tabs = installBroadcast();
  });

  it('바뀌었다는 것만 보낸다. 듣는 탭은 한 번 받고, 그만 들으면 받지 않는다', async () => {
    const heard = vi.fn();
    const stop = onLoginChange(heard);
    const other = new BroadcastChannel('jp:login');
    other.postMessage('changed');
    await wait();
    expect(heard).toHaveBeenCalledTimes(1);
    other.postMessage({ type: '모르는 알림' });
    await wait();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    other.postMessage('changed');
    await wait();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('자기가 보낸 알림은 자기가 받지 않는다', async () => {
    const heard = vi.fn();
    const stop = onLoginChange(heard);
    announceLoginChange();
    await wait();
    expect(tabs.sent).toEqual(['changed']);
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it.each([
    ['로그인', 'POST /auth/login', () => authApi.login({ email: ME.email, password: 'password-1234567' })],
    ['로그아웃', 'POST /auth/logout', () => authApi.logout()],
    ['구글 가입', 'POST /auth/google/signup', () => authApi.completeGoogleSignup({ name: '검수', ageOver14: true })],
    ['새 비밀번호(모든 기기 로그아웃)', 'POST /auth/password/reset', () => authApi.resetPassword({ token: 't', newPassword: 'password-1234567' })],
    ['새 이메일 인증(모든 기기 로그아웃)', 'POST /me/email/verify', () => meApi.verifyEmailChange({ token: 't' })],
    ['탈퇴', 'DELETE /me', () => meApi.deleteAccount()],
  ])('%s: 성공했을 때만 한 번 알리고, 회원 정보를 넣지 않는다', async (_, route, run) => {
    let ok = false;
    mockApi({ 'GET /auth/csrf': () => json(204), [route]: () => (ok ? json(200, ME) : problem(503, 'INTERNAL_ERROR', '잠시 후 다시')) });
    await expect(run()).rejects.toBeDefined();
    expect(tabs.sent).toEqual([]);
    ok = true;
    await run();
    expect(tabs.sent).toEqual(['changed']);
  });

  it('구글 로그인은 떠날 때 표시해 두고, 돌아와 화면을 열었을 때 한 번만 알린다', () => {
    announceGoogleLogin();
    expect(tabs.sent).toEqual([]);
    startGoogleLogin();
    expect(tabs.sent).toEqual([]);
    announceGoogleLogin();
    announceGoogleLogin();
    expect(tabs.sent).toEqual(['changed']);
    startGoogleLogin();
    forgetGoogleLogin();
    announceGoogleLogin();
    expect(tabs.sent).toEqual(['changed']);
  });

  it('알리는 기능이 없거나 막힌 브라우저에서는 아무 일 없이 지나간다', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    expect(() => announceLoginChange()).not.toThrow();
    expect(() => onLoginChange(vi.fn())()).not.toThrow();
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          throw new Error('막힘');
        }
      }
    );
    expect(() => announceLoginChange()).not.toThrow();
    expect(() => onLoginChange(vi.fn())()).not.toThrow();
  });
});
