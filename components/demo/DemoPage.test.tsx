import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AppDataLoader from '@components/app/AppDataLoader';
import AppShell from '@components/layouts/app/AppShell';
import NoticeCenter from '@components/notice/NoticeCenter';
import { json, mockApi } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { resetViewport, setViewportWidth } from '@/test/viewport';
import { DEFAULT_SETTINGS } from '@store/slices/settingsSlice';
import { apiClient } from '@utils/api';
import { LAST_VIEW_KEY } from '@utils/storage/lastViewStorage';

import DemoPage from './DemoPage';

const ME = { email: 'qa-fe@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };

/** 로그인한 브라우저처럼 실제 서버가 답할 준비가 돼 있어도 — 둘러보기는 한 번도 부르지 않아야 한다 */
const realServer = () =>
  mockApi({
    'GET /auth/csrf': () => json(204),
    'GET /me': () => json(200, ME),
    'GET /categories': () => json(200, []),
    'GET /schedules': () => json(200, []),
    'GET /todos': () => json(200, []),
    'GET /memos': () => json(200, []),
  });

const openDemo = () => {
  window.history.replaceState(null, '', '/demo');
  return renderWithStore(
    <>
      <DemoPage />
      <NoticeCenter />
    </>
  );
};

const guide = async () => within(await screen.findByRole('alertdialog', { name: '가입하면 저장돼요' }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 4, 10, 0)); // 11/4(수)
  setViewportWidth(1440);
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  resetViewport();
  window.history.replaceState(null, '', '/');
});

describe('둘러보기 /demo — 예시 화면 (US-40 AC1·AC2, 06 SITE-08)', () => {
  it('상단 안내 "예시 화면이에요. 입력한 내용은 저장되지 않아요." + [가입하기]→/signup · [로그인]→/login', async () => {
    realServer();
    openDemo();
    const banner = within(await screen.findByRole('region', { name: '둘러보기 안내' }));
    expect(banner.getByText('예시 화면이에요. 입력한 내용은 저장되지 않아요.')).toBeInTheDocument();
    expect(banner.getByRole('link', { name: '가입하기' })).toHaveAttribute('href', '/signup');
    expect(banner.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  });

  it('오늘이 있는 월간 달력에 예시 일정, 사이드바 Todo에 예시 Todo — 로그인한 브라우저여도 실제 서버 요청 0회', async () => {
    const api = realServer();
    openDemo();
    expect(await screen.findByLabelText('월간 달력')).toBeInTheDocument();
    expect(screen.getAllByText('2026년 11월').length).toBeGreaterThan(0);
    expect((await screen.findAllByRole('checkbox', { name: '주간 계획 세우기 완료' })).length).toBeGreaterThan(0);
    expect(api.all()).toHaveLength(0);
  });
});

describe('둘러보기 — 저장하려 하면 (US-40 AC4, 06 SITE-08 저장하려 할 때)', () => {
  it('Todo 완료 체크 → 바꾸기 전에 "가입하면 저장돼요" 안내, 체크는 그대로, 요청 0회, 콘솔 오류 없음 (#351 PO 답 11-14)', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const api = realServer();
    const { user } = openDemo();
    const box = (await screen.findAllByRole('checkbox', { name: '주간 계획 세우기 완료' }))[0];
    await user.click(box);
    const dialog = await guide();
    expect(dialog.getByText('둘러보기에서는 저장할 수 없어요. 입력한 내용은 가입해도 옮겨지지 않아요.')).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: '가입하기' })).toHaveAttribute('href', '/signup');
    expect(dialog.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
    for (const box of screen.getAllByRole('checkbox', { name: '주간 계획 세우기 완료' })) expect(box).not.toBeChecked();
    await user.click(dialog.getByRole('button', { name: '계속 둘러보기' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.all()).toHaveLength(0);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('일정 추가 창에서 [저장] → 안내, [계속 둘러보기]면 쓰던 창과 입력이 그대로 · 오류 문구 없음 · 요청 0회 · 콘솔 오류 없음 (#351)', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const api = realServer();
    const { user } = openDemo();
    await user.click((await screen.findAllByRole('button', { name: '추가' }))[0]);
    await user.click((await screen.findAllByRole('menuitem', { name: '일정' }))[0]);
    const title = (await screen.findAllByRole('textbox', { name: '제목' }))[0];
    await user.type(title, '둘러보기 일정');
    const saves = screen.getAllByRole('button', { name: '저장' });
    await user.click(saves[saves.length - 1]);
    const dialog = await guide();
    await user.click(dialog.getByRole('button', { name: '계속 둘러보기' }));
    expect(screen.getAllByRole('textbox', { name: '제목' })[0]).toHaveValue('둘러보기 일정');
    expect(screen.queryByText(/저장하지 못했어요|오류/)).not.toBeInTheDocument();
    expect(api.all()).toHaveLength(0);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('브라우저 저장소(localStorage·sessionStorage)에 예시·입력을 남기지 않는다', async () => {
    realServer();
    const { user } = openDemo();
    await user.click((await screen.findAllByRole('checkbox', { name: '주간 계획 세우기 완료' }))[0]);
    await guide();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('둘러보기 경계 (US-40 AC3)', () => {
  it('둘러보기 화면을 떠나면 다시 실제 서버로 보낸다 (예시가 앱에 섞이지 않음)', async () => {
    const api = realServer();
    const { unmount } = openDemo();
    (await screen.findAllByRole('checkbox', { name: '주간 계획 세우기 완료' }))[0];
    unmount();
    await Promise.resolve(); // 떠난 뒤 (해제는 StrictMode 대비로 한 틱 뒤에 끝남)
    await apiClient.get('/categories');
    await waitFor(() => expect(api.calls('GET /categories')).toHaveLength(1));
  });
});

describe('둘러보기의 ⚙ 설정 및 계정 (D-109 · D-093 실계정 메뉴 노출 금지)', () => {
  it('⚙를 열어도 계정·이메일·내 계정·로그아웃이 없고, 실제 서버 요청 0회', async () => {
    const api = realServer();
    const { user } = openDemo();
    const header = await screen.findByRole('banner', { name: '달력 도구' });
    await user.click(within(header).getByRole('button', { name: '설정 및 계정' }));
    const menu = screen.getByRole('dialog', { name: '설정 및 계정' });
    expect(within(menu).queryByRole('link', { name: '내 계정' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: '로그아웃' })).not.toBeInTheDocument();
    expect(within(menu).queryByText(/@/)).not.toBeInTheDocument();
    expect(api.all()).toHaveLength(0);
  });
});

describe('둘러보기와 마지막에 본 화면 (US-27·40, D-093, #443)', () => {
  afterEach(() => vi.restoreAllMocks());

  /** jp.lastView를 읽고 쓰고 지운 일 */
  const watchStorage = () => {
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) => vi.spyOn(Storage.prototype, method));
    return () => {
      const touched = spies.flatMap((spy) => spy.mock.calls.filter(([key]) => key === LAST_VIEW_KEY).map(() => spy.getMockName()));
      spies.forEach((spy) => spy.mockRestore());
      return touched;
    };
  };
  const pcView = async (user: ReturnType<typeof openDemo>['user'], name: string, label: string) => {
    const header = await screen.findByRole('banner', { name: '달력 도구' });
    await user.click(within(header).getByRole('button', { name }));
    expect(await screen.findByLabelText(label)).toBeInTheDocument();
  };
  const mobileView = async (user: ReturnType<typeof openDemo>['user'], name: string) => {
    await user.click(await screen.findByRole('button', { name: /^화면 선택: / }));
    await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name }));
    expect(screen.getByRole('button', { name: /^화면 선택: / })).toHaveTextContent(name);
  };

  it.each([
    ['빈 저장소', null],
    ['회원이 남긴 값', 'LIST'],
  ])('PC에서 보기를 바꿔도 읽거나 쓰거나 지우지 않는다: %s', async (_, saved) => {
    if (saved) localStorage.setItem(LAST_VIEW_KEY, saved);
    const touched = watchStorage();
    realServer();
    const { user } = openDemo();
    expect(await screen.findByLabelText('월간 달력')).toBeInTheDocument(); // 남은 값이 아니라 늘 월간으로 시작
    await pcView(user, '주', '주간 시간표');
    await pcView(user, '일', '일간 시간표');
    expect(touched()).toEqual([]);
    expect(localStorage.getItem(LAST_VIEW_KEY)).toBe(saved);
  });

  it.each([
    ['빈 저장소', null],
    ['회원이 남긴 값', 'DAY'],
  ])('모바일에서 3일·목록으로 바꿔도 그대로: %s', async (_, saved) => {
    setViewportWidth(390);
    if (saved) localStorage.setItem(LAST_VIEW_KEY, saved);
    const touched = watchStorage();
    realServer();
    const { user } = openDemo();
    await mobileView(user, '3일');
    await mobileView(user, '목록');
    expect(touched()).toEqual([]);
    expect(localStorage.getItem(LAST_VIEW_KEY)).toBe(saved);
  });

  it('둘러보기를 떠난 뒤 회원 달력은 남은 값으로 시작하고, 바꾼 보기를 기억한다', async () => {
    localStorage.setItem(LAST_VIEW_KEY, 'WEEK');
    realServer();
    const demo = openDemo();
    await pcView(demo.user, '일', '일간 시간표');
    demo.unmount();
    await Promise.resolve();

    mockApi({
      'GET /settings': () => json(200, { ...DEFAULT_SETTINGS, startView: 'LAST' }),
      'GET /categories': () => json(200, []),
      'GET /schedules': () => json(200, []),
      'GET /todos': () => json(200, []),
      'GET /memos': () => json(200, []),
    });
    const member = renderWithStore(
      <AppDataLoader>
        <AppShell />
      </AppDataLoader>
    );
    expect(await screen.findByLabelText('주간 시간표')).toBeInTheDocument();
    await pcView(member.user, '월', '월간 달력');
    expect(localStorage.getItem(LAST_VIEW_KEY)).toBe('MONTH');
  });
});

describe('둘러보기의 달력 설정 (US-26·40, D-093, #443·#396)', () => {
  const openSettings = async (user: ReturnType<typeof openDemo>['user']) => {
    const header = await screen.findByRole('banner', { name: '달력 도구' });
    await user.click(within(header).getByRole('button', { name: '설정 및 계정' }));
    await user.click(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: /달력 설정/ }));
    return within(await screen.findByRole('region', { name: '달력 설정' }));
  };

  it('바꿀 수 없다고 안내하고, 바로 저장된다는 회원 안내는 보이지 않는다', async () => {
    realServer();
    const { user } = openDemo();
    const panel = await openSettings(user);
    expect(panel.getByText('둘러보기에서는 달력 설정을 바꿀 수 없어요.')).toBeInTheDocument();
    expect(panel.queryByText('바꾸면 바로 저장되고 달력에 적용돼요.')).not.toBeInTheDocument();
  });

  it('섹션 순서를 누르면 가입 안내, [계속 둘러보기]면 순서는 그대로이고 누르던 버튼으로 초점이 돌아온다', async () => {
    const api = realServer();
    const { user } = openDemo();
    const panel = await openSettings(user);
    const names = () => panel.getAllByRole('checkbox', { name: /표시$/ }).map((box) => box.getAttribute('aria-label'));
    const before = names();
    const down = panel.getByRole('button', { name: 'Todo 아래로' });
    await user.click(down);
    await user.click((await guide()).getByRole('button', { name: '계속 둘러보기' }));
    expect(names()).toEqual(before);
    await waitFor(() => expect(down).toHaveFocus());
    expect(api.all()).toHaveLength(0);
  });

  it('섹션 ▲▼·표시 줄과 가입 안내의 세 버튼은 누르는 자리가 44px 이상이다', async () => {
    realServer();
    const { user } = openDemo();
    const panel = await openSettings(user);
    for (const button of panel.getAllByRole('button', { name: /(위로|아래로)$/ })) expect(button).toHaveClass('h-11', 'w-11');
    for (const box of panel.getAllByRole('checkbox', { name: /표시$/ })) expect(box.closest('label')).toHaveClass('min-h-11');
    await user.click(panel.getByRole('button', { name: 'Todo 아래로' }));
    const dialog = await guide();
    expect(dialog.getByRole('link', { name: '가입하기' })).toHaveClass('min-h-11');
    expect(dialog.getByRole('button', { name: '계속 둘러보기' })).toHaveClass('min-h-11');
    expect(dialog.getByRole('link', { name: '로그인' })).toHaveClass('min-h-11', 'min-w-11');
  });
});
