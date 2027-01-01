import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Schedule, Settings } from '@/types/api';
import { CATEGORIES, schedule } from '@/test/fixtures';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import { fetchCategories } from '@store/slices/categorySlice';
import { selectNotices } from '@store/slices/noticeSlice';
import { DEFAULT_SETTINGS, fetchSettings } from '@store/slices/settingsSlice';
import { selectDarkMode } from '@store/slices/themeSlice';
import { makeStore } from '@store/store';
import { LAST_VIEW_KEY } from '@utils/storage/lastViewStorage';

import AppShell from './AppShell';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0)); // 2026-09-25(금)
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

const setup = async ({
  width = 1440,
  settings = DEFAULT_SETTINGS,
  patch,
  schedules = [],
  reread,
}: { width?: number; settings?: Settings; patch?: () => MockResponse | Promise<MockResponse>; schedules?: Schedule[]; reread?: () => MockResponse } = {}) => {
  setViewportWidth(width);
  let reads = 0; // 앱을 열 때 한 번, 그다음부터는 다시 읽기
  const api = mockApi({
    'GET /settings': () => (reread && reads++ > 0 ? reread() : json(200, settings)),
    'PATCH /settings': patch ?? ((req) => json(200, { ...settings, ...(req.body as object) })),
    'GET /schedules': () => json(200, schedules),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, []),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, []),
    'GET /dday-marks': () => json(200, []),
    'GET /diaries': () => json(200, []),
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  await store.dispatch(fetchSettings());
  return { api, ...renderWithStore(<AppShell />, { store }) };
};

type User = Awaited<ReturnType<typeof setup>>['user'];
const pcGear = () => within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '설정 및 계정' });
const openFromPcMenu = async (user: User) => {
  await user.click(pcGear());
  await user.click(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' }));
  return screen.getByRole('region', { name: '달력 설정' });
};
type Panel = Pick<ReturnType<typeof within>, 'getByRole'>;
/** [표시][숨김]은 주차 표시와 작은 Todo 체크칸에 모두 있어 묶음 이름으로 찾는다 */
const weekNumberChoice = (panel: Panel, name: '표시' | '숨김') => within(panel.getByRole('group', { name: '주차 표시' })).getByRole('radio', { name });
const SMALL = /^작은 Todo 체크칸/;
const smallChoice = (panel: Panel, name: '표시' | '숨김') => within(panel.getByRole('group', { name: SMALL })).getByRole('radio', { name });
const lastPatch = (api: Awaited<ReturnType<typeof setup>>['api']) => api.calls('PATCH /settings').at(-1)?.body;

describe('달력 설정 패널 — PC (US-26, #396 3dbb81f · v1.3.1)', () => {
  it("⚙ → 설정 및 계정 → '달력 설정' → 메뉴가 닫히고 사이드바 자리에 패널, 제목에 초점", async () => {
    const { user } = await setup();
    const panel = await openFromPcMenu(user);
    expect(screen.queryByRole('dialog', { name: '설정 및 계정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: '사이드바' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: '달력 설정' })).toHaveFocus();
    expect(within(panel).getByText('바꾸면 바로 저장되고 달력에 적용돼요.')).toBeInTheDocument();
  });

  it('항목 순서: 주 시작 요일 · 주차 표시(D-130 v1.8) · 처음 화면 · 시간 표시 · 시간표 칸 · 작은 Todo 체크칸(D-154) · 다크 모드 · 색 테마 · 사이드바 섹션 · 카테고리 관리, 지금 값이 골라져 있다', async () => {
    const { user } = await setup();
    const panel = await openFromPcMenu(user);
    const groups = within(panel).getAllByRole('group').map((group) => group.getAttribute('aria-label') ?? group.querySelector('legend')?.textContent?.trim());
    expect(groups).toEqual(['주 시작 요일', '주차 표시', '처음 화면', '시간 표시', '시간표 칸 주·일간 눈금선 간격', '작은 Todo 체크칸 주·일간 시간표', '색 테마']);
    expect(within(panel).getByRole('radio', { name: '일요일' })).toBeChecked();
    expect(weekNumberChoice(within(panel), '표시')).toBeChecked();
    expect(within(panel).getByRole('radio', { name: '월간' })).toBeChecked();
    expect(within(panel).getByRole('radio', { name: /24시간/ })).toBeChecked();
    expect(within(panel).getByRole('radio', { name: '1시간' })).toBeChecked();
    expect(within(panel).getByRole('switch', { name: '다크 모드' })).not.toBeChecked();
    expect(within(panel).getByRole('radio', { name: '녹색' })).toBeChecked();
    expect(within(panel).getByRole('list', { name: '섹션 편집' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /카테고리 관리/ })).toBeInTheDocument();
    expect(within(panel).getByRole('radio', { name: /마지막에 본 화면/ })).toHaveAccessibleName('마지막에 본 화면 이 기기에서만');
  });

  it("바꾸면 바로 그 항목만 PATCH, '저장했어요.' (SET-05)", async () => {
    const { user, api, store } = await setup();
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('radio', { name: '월요일' }));
    expect(lastPatch(api)).toEqual({ weekStartDay: 'MON' });
    await waitFor(() => expect(within(panel).getByRole('status')).toHaveTextContent('저장했어요.'));
    await user.click(within(panel).getByRole('radio', { name: /마지막에 본 화면/ }));
    expect(lastPatch(api)).toEqual({ startView: 'LAST' });
    await user.click(within(panel).getByRole('radio', { name: /12시간/ }));
    expect(lastPatch(api)).toEqual({ timeFormat: '12H' });
    await user.click(within(panel).getByRole('radio', { name: '30분' }));
    expect(lastPatch(api)).toEqual({ slotMinutes: 30 });
    await user.click(within(panel).getByRole('switch', { name: '다크 모드' }));
    expect(lastPatch(api)).toEqual({ darkMode: true });
    expect(selectDarkMode(store.getState())).toBe(true); // 테마 즉시 반영
    await user.click(within(panel).getByRole('radio', { name: '갈색' }));
    expect(lastPatch(api)).toEqual({ colorTheme: 'BROWN' });
    await user.click(within(panel).getByRole('checkbox', { name: '메모 표시' }));
    expect(lastPatch(api)).toMatchObject({ sidebarItems: expect.arrayContaining([{ type: 'MEMO', visible: false }]) });
  });

  it('저장에 실패하면 값을 되돌리고 패널 위 안내 줄에 알린다', async () => {
    const { user } = await setup({ patch: () => problem(500, 'INTERNAL', '실패') });
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('radio', { name: '월요일' }));
    await waitFor(() => expect(within(panel).getByRole('status')).toHaveTextContent('주 시작 요일: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.'));
    expect(within(panel).getByRole('radio', { name: '일요일' })).toBeChecked();
  });

  it('× 닫기 → 원래 사이드바로, 초점은 ⚙ · Esc도 같다 (D-117 방식)', async () => {
    const { user } = await setup();
    let panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('button', { name: '달력 설정 닫기' }));
    expect(screen.queryByRole('region', { name: '달력 설정' })).not.toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: '사이드바' })).toBeInTheDocument();
    expect(pcGear()).toHaveFocus();
    panel = await openFromPcMenu(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: '달력 설정' })).not.toBeInTheDocument();
    expect(pcGear()).toHaveFocus();
  });

  it("‹ 뒤로 → 설정 및 계정 메뉴가 다시 열리고 '달력 설정'에 초점", async () => {
    const { user } = await setup();
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('button', { name: '설정 및 계정으로' }));
    const menu = screen.getByRole('dialog', { name: '설정 및 계정' });
    expect(within(menu).getByRole('button', { name: '달력 설정' })).toHaveFocus();
  });

  it('사이드바가 닫혀 있어도 같은 자리에 열리고, 닫으면 닫힌 막대로 (D-024)', async () => {
    const { user } = await setup({ settings: { ...DEFAULT_SETTINGS, sidebarOpen: false } });
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('button', { name: '달력 설정 닫기' }));
    expect(screen.getByRole('complementary', { name: '사이드바 (닫힘)' })).toBeInTheDocument();
  });

  it('[카테고리 관리 ›] → 기존 카테고리 관리 창', async () => {
    const { user } = await setup();
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('button', { name: /카테고리 관리/ }));
    expect(screen.getByRole('dialog', { name: '카테고리 관리' })).toBeInTheDocument();
  });
});

describe('다크 모드 스위치 모양 (#504, 시안 calendar-settings)', () => {
  it('기본 체크박스 모양을 지우고, Space로 켜고 끈다', async () => {
    const { user, api } = await setup();
    const panel = await openFromPcMenu(user);
    const toggle = within(panel).getByRole('switch', { name: '다크 모드' });
    expect(toggle).toHaveClass('appearance-none', 'rounded-full');
    toggle.focus();
    await user.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(lastPatch(api)).toEqual({ darkMode: true });
  });
});

describe('태블릿 겹침 패널 (820, D-039)', () => {
  it('달력 쪽을 누르면 닫힌다', async () => {
    const { user } = await setup({ width: 820 });
    await openFromPcMenu(user);
    await user.click(screen.getByTestId('calendar-settings-backdrop'));
    expect(screen.queryByRole('region', { name: '달력 설정' })).not.toBeInTheDocument();
  });
});

describe('모바일 달력 설정 화면 (390)', () => {
  const openFromMobile = async (user: User) => {
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: '설정 및 계정' }));
    await user.click(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' }));
    return screen.getByRole('dialog', { name: '달력 설정' });
  };

  it("설정 및 계정 화면 → '달력 설정' → 전체 화면, ‹ 뒤로(또는 Esc) → 설정 및 계정 화면의 '달력 설정'에 초점", async () => {
    const { user } = await setup({ width: 390 });
    const screenEl = await openFromMobile(user);
    expect(within(screenEl).getByRole('heading', { name: '달력 설정' })).toHaveFocus();
    expect(within(screenEl).queryByRole('button', { name: '달력 설정 닫기' })).not.toBeInTheDocument(); // 닫기 대신 뒤로
    await user.click(within(screenEl).getByRole('button', { name: '설정 및 계정으로' }));
    expect(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' })).toHaveFocus();

    await user.click(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '달력 설정' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' })).toHaveFocus();
  });
});

describe('모바일 달력 설정에서 연 카테고리 관리 (390, #504)', () => {
  const openManager = async () => {
    const view = await setup({ width: 390 });
    const { user } = view;
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: '설정 및 계정' }));
    await user.click(within(screen.getByRole('dialog', { name: '설정 및 계정' })).getByRole('button', { name: '달력 설정' }));
    await user.click(within(settingsScreen()).getByRole('button', { name: /카테고리 관리/ }));
    return { ...view, manager: screen.getByRole('dialog', { name: '카테고리 관리' }) };
  };
  const settingsScreen = () => screen.getByRole('dialog', { name: '달력 설정' });
  const opener = () => within(settingsScreen()).getByRole('button', { name: /카테고리 관리/ });
  const layerOf = (el: HTMLElement) => Number(/(?:^|\s)z-\[?(\d+)/.exec((el.closest('.fixed') as HTMLElement).className)?.[1]);

  it('설정 화면보다 앞에 그려진다 (층이 같거나 높고 문서에서 뒤)', async () => {
    const { manager } = await openManager();
    expect(layerOf(manager)).toBeGreaterThanOrEqual(layerOf(settingsScreen()));
    expect(settingsScreen().compareDocumentPosition(manager) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('초점이 창 안으로 가고 Tab·Shift+Tab이 뒤의 설정 화면으로 새지 않는다', async () => {
    const { user, manager } = await openManager();
    expect(within(manager).getByRole('heading', { name: '카테고리 관리' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(manager).toContainElement(document.activeElement as HTMLElement);
    for (let i = 0; i < 3; i += 1) {
      await user.tab();
      expect(manager).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it.each(['뒤로', 'Esc'])('%s로 닫으면 설정 화면은 그대로이고 [카테고리 관리]로 초점이 돌아온다', async (how) => {
    const { user, manager } = await openManager();
    if (how === 'Esc') await user.keyboard('{Escape}');
    else await user.click(within(manager).getByRole('button', { name: '뒤로' }));
    expect(screen.queryByRole('dialog', { name: '카테고리 관리' })).not.toBeInTheDocument();
    expect(opener()).toHaveFocus();
  });

  it("쓰던 것이 있으면 '작성을 취소할까요?' 안에서만 초점이 돌고, 계속 작성은 쓰던 칸으로·작성 취소는 [카테고리 관리]로", async () => {
    const { user, manager } = await openManager();
    const name = within(within(manager).getByRole('group', { name: '새 카테고리' })).getByRole('textbox', { name: '이름' });
    await user.type(name, '독서');
    await user.keyboard('{Escape}');
    const confirm = screen.getByRole('alertdialog', { name: '작성을 취소할까요?' });
    expect(within(confirm).getByRole('button', { name: '계속 작성' })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(within(confirm).getByRole('button', { name: '계속 작성' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(name).toHaveFocus();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(opener()).toHaveFocus();
  });
});

describe("'마지막에 본 화면' 기억 (US-27, D-029)", () => {
  it('보기를 바꾸면 이 브라우저에 기억한다', async () => {
    const { user } = await setup({ width: 390 });
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: /^화면 선택: / }));
    await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name: '목록' }));
    expect(localStorage.getItem(LAST_VIEW_KEY)).toBe('LIST');
  });
});

describe('주 시작 요일 반영 (US-26 SET-01, D-024)', () => {
  const MONDAY = { ...DEFAULT_SETTINGS, weekStartDay: 'MON' as const };

  it('월요일이면 월간 요일 머리·미니 달력·주간 칸·PC 제목이 월요일부터', async () => {
    const { user } = await setup({ settings: MONDAY });
    const monthly = screen.getByLabelText('월간 달력');
    expect(within(monthly).getAllByText(/^[일월화수목금토]$/).map((h) => h.textContent)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    const mini = within(screen.getByRole('complementary', { name: '사이드바' })).getByRole('region', { name: '미니 달력' });
    expect(within(mini).getAllByRole('button')[0]).toHaveAccessibleName('1일 (화)'); // 9/1(화)은 둘째 칸
    expect(mini.querySelector('span[aria-hidden="true"]')?.textContent).toBe('월');
    await user.click(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '주' }));
    expect(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('heading')).toHaveTextContent('9월 21일 – 27일');
    const columns = within(screen.getByLabelText('주간 시간표'))
      .getAllByRole('group')
      .map((g) => g.getAttribute('aria-label'))
      .filter((name) => name?.endsWith('시간표'));
    expect(columns[0]).toBe('9월 21일 (월) 시간표');
    expect(columns[6]).toBe('9월 27일 (일) 시간표');
  });

  it('모바일 목록 보기도 월요일부터', async () => {
    const { user } = await setup({ width: 390, settings: MONDAY });
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: /^화면 선택: / }));
    await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name: '목록' }));
    const sections = within(screen.getByRole('region', { name: '목록 보기' })).getAllByRole('region');
    expect(sections[0]).toHaveAccessibleName('9월 21일 (월)');
    expect(sections[6]).toHaveAccessibleName('9월 27일 (일)');
  });

  it('패널에서 바꾸면 달력이 바로 바뀐다', async () => {
    const { user } = await setup();
    const panel = await openFromPcMenu(user);
    await user.click(within(panel).getByRole('radio', { name: '월요일' }));
    expect(within(screen.getByLabelText('월간 달력')).getAllByText(/^[일월화수목금토]$/)[0]).toHaveTextContent('월');
  });
});

describe('12시간 표시 · 시간표 칸 30분 (US-26 SET-03·04, #396 v1.3.1)', () => {
  const DENTIST = schedule({ id: 4, title: '치과', start: '2026-09-25T14:30:00', end: '2026-09-25T15:00:00', categoryId: 2 });
  const TWELVE = { ...DEFAULT_SETTINGS, timeFormat: '12H' as const };

  it('PC: 월간 막대 앞 시각·주간 블록·시간 눈금이 오전/오후 h:mm', async () => {
    const { user } = await setup({ settings: TWELVE, schedules: [DENTIST] });
    expect(await within(screen.getByLabelText('월간 달력')).findByText('오후 2:30')).toBeInTheDocument();
    await user.click(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '주' }));
    const week = screen.getByLabelText('주간 시간표');
    expect(await within(week).findByRole('button', { name: '치과, 오후 2:30~오후 3:00' })).toBeInTheDocument();
    expect(within(week).getByText('오후 1:00')).toBeInTheDocument();
    expect(within(week).queryByText('13:00')).not.toBeInTheDocument();
  });

  it('모바일 주간의 좁은 눈금은 숫자만, 0시·12시에만 오전·오후 · 목록 보기 시각도 12시간', async () => {
    const { user } = await setup({ width: 390, settings: TWELVE, schedules: [DENTIST] });
    const pick = async (label: string) => {
      await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: /^화면 선택: / }));
      await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name: label }));
    };
    await pick('주간');
    const week = screen.getByLabelText('주간 시간표');
    expect(within(week).getByText('오전 12')).toBeInTheDocument();
    expect(within(week).getByText('오후 12')).toBeInTheDocument();
    expect(within(week).queryByText('13')).not.toBeInTheDocument();
    await pick('목록');
    const friday = within(screen.getByRole('region', { name: '목록 보기' })).getByRole('region', { name: '9월 25일 (금)' });
    await waitFor(() => expect(within(friday).getByRole('listitem')).toHaveTextContent(/오후 2:30.*오후 3:00.*치과/));
  });

  it('칸 30분이면 정각 사이에 30분 점선을 더하고(높이는 그대로), 1시간이면 없다', async () => {
    const { user } = await setup({ settings: { ...DEFAULT_SETTINGS, slotMinutes: 30 } });
    await user.click(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '주' }));
    expect(screen.getByLabelText('주간 시간표').querySelectorAll('[data-half-hour-line]')).toHaveLength(24);
  });

  it('칸 1시간(기본)이면 30분 점선이 없다', async () => {
    const { user } = await setup();
    await user.click(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '주' }));
    expect(screen.getByLabelText('주간 시간표').querySelectorAll('[data-half-hour-line]')).toHaveLength(0);
  });
});

describe('좁은 패널에서도 선택지 이름이 글자 단위로 끊기지 않게 (#443 PO·대표님 2026-12-05)', () => {
  it("'12시간'·'녹색'·'갈색'·'무채색' 같은 이름과 보조 글자는 각자 줄바꿈 없는 칸에 있고, 나란한 선택지는 칸 단위로만 다음 줄로 넘어간다", async () => {
    const { user } = await setup({ width: 820 });
    const panel = await openFromPcMenu(user);
    for (const name of ['12시간', '24시간', '녹색', '갈색', '무채색', '일요일', '월요일', '30분', '1시간']) {
      expect(within(panel).getByText(name)).toHaveClass('whitespace-nowrap');
    }
    expect(within(panel).getByText('오후 1:00')).toHaveClass('whitespace-nowrap');
    for (const group of ['시간 표시', '색 테마', '주 시작 요일']) {
      const options = within(panel).getByRole('group', { name: new RegExp(`^${group}`) }).querySelector('[data-choices]');
      expect(options).toHaveAttribute('data-choices', 'wrap');
    }
    // 이름과 보조 글자는 화면 읽기에서 띄어 읽힌다
    expect(within(panel).getByRole('radio', { name: /12시간/ })).toHaveAccessibleName('12시간 오후 1:00');
  });
});

describe('주차 표시 (D-130·136, #458 승인 b29d91e week-numbers.html · v1.8 · #453 계약)', () => {
  const HIDDEN = { ...DEFAULT_SETTINGS, showWeekNumbers: false };
  const weekly = async (user: User) => {
    await user.click(within(screen.getByRole('banner', { name: '달력 도구' })).getByRole('button', { name: '주' }));
    return screen.getByLabelText('주간 시간표');
  };

  it("기본(표시): 월간 주차 열과 PC 주간 시간 눈금 위 'n주'(화면 읽기 'n주차')가 함께 보인다", async () => {
    const { user } = await setup();
    expect(screen.getByText('39주차')).toBeInTheDocument(); // 월간 9/21 줄
    const week = await weekly(user);
    const label = within(week).getByText('39주차');
    expect(label.previousElementSibling).toHaveTextContent('39주'); // 보이는 글자는 그대로
  });

  it('숨김이면 월간 주차 열·PC 주간 주차가 모두 없다', async () => {
    const { user } = await setup({ settings: HIDDEN });
    const monthly = screen.getByLabelText('월간 달력');
    expect(within(monthly).queryByText('주차')).not.toBeInTheDocument();
    expect(within(monthly).queryByText(/\d주차$/)).not.toBeInTheDocument();
    expect(within(await weekly(user)).queryByText(/\d주차$/)).not.toBeInTheDocument();
  });

  it("예전 서버가 showWeekNumbers를 보내지 않으면 표시로 본다 (D-136)", async () => {
    const { showWeekNumbers: _omit, ...legacy } = DEFAULT_SETTINGS;
    await setup({ settings: legacy as Settings });
    expect(screen.getByText('39주차')).toBeInTheDocument();
  });

  it("패널 '주 시작 요일' 아래 [표시][숨김] → 숨김을 고르면 이 항목만 PATCH하고 월간에서 바로 사라진다", async () => {
    const { user, api } = await setup();
    const panel = await openFromPcMenu(user);
    await user.click(weekNumberChoice(within(panel), '숨김'));
    expect(screen.queryByText('39주차')).not.toBeInTheDocument();
    await waitFor(() => expect(lastPatch(api)).toEqual({ showWeekNumbers: false }));
    expect(await within(panel).findByText('저장했어요.')).toBeInTheDocument();
  });

  it('저장에 실패하면 표시로 되돌리고 안내한다', async () => {
    const { user } = await setup({ patch: () => problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') });
    const panel = await openFromPcMenu(user);
    await user.click(weekNumberChoice(within(panel), '숨김'));
    expect(await within(panel).findByText('주차 표시: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.')).toBeInTheDocument();
    expect(weekNumberChoice(within(panel), '표시')).toBeChecked();
    expect(screen.getByText('39주차')).toBeInTheDocument();
  });

  it('모바일 3일·주간 보기에는 주차를 더하지 않는다 (v1.8 범위 밖)', async () => {
    const { user } = await setup({ width: 390 });
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: /^화면 선택: / }));
    await user.click(within(screen.getByRole('listbox', { name: '화면 선택' })).getByRole('option', { name: '3일' }));
    expect(within(screen.getByLabelText('3일 시간표')).queryByText(/\d주차$/)).not.toBeInTheDocument();
  });
});

describe('설정을 응답 전에 연달아 바꿀 때 (SET-05, D-136, #463)', () => {
  const FAILED = '주차 표시: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.';
  /** 표시(저장됨) → 숨김 → 표시. 답은 replies로 하나씩 준다 */
  const hideThenShow = async () => {
    const replies: ((ok: boolean) => void)[] = [];
    const view = await setup({
      patch: () =>
        new Promise<MockResponse>((resolve) =>
          replies.push((ok) => resolve(ok ? json(200, DEFAULT_SETTINGS) : problem(500, 'INTERNAL', '실패')))
        ),
    });
    const panel = within(await openFromPcMenu(view.user));
    await view.user.click(weekNumberChoice(panel, '숨김'));
    expect(screen.queryByText('39주차')).not.toBeInTheDocument();
    await view.user.click(weekNumberChoice(panel, '표시'));
    return { ...view, panel, replies };
  };

  it('둘 다 실패하면 표시와 월간 주차가 남고, 안내는 마지막 요청이 끝난 뒤에만 나온다', async () => {
    const { panel, replies } = await hideThenShow();
    replies[0](false);
    await waitFor(() => expect(replies).toHaveLength(2));
    expect(panel.getByRole('status')).toBeEmptyDOMElement();
    replies[1](false);
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent(FAILED));
    expect(weekNumberChoice(panel, '표시')).toBeChecked();
    expect(screen.getByText('39주차')).toBeInTheDocument();
  });

  it("앞은 실패하고 뒤가 늦게 저장되면 표시가 남고 '저장했어요.'만 나온다", async () => {
    const { panel, replies, api } = await hideThenShow();
    replies[0](false);
    await waitFor(() => expect(replies).toHaveLength(2));
    expect(panel.getByRole('status')).toBeEmptyDOMElement();
    replies[1](true);
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent('저장했어요.'));
    expect(weekNumberChoice(panel, '표시')).toBeChecked();
    expect(api.calls('PATCH /settings').map((call) => call.body)).toEqual([{ showWeekNumbers: false }, { showWeekNumbers: true }]);
  });

  /** 주차 숨김 → 주 시작 월요일을 이어서 바꾼다 */
  const twoItems = async () => {
    const replies: ((ok: boolean) => void)[] = [];
    const view = await setup({
      patch: () =>
        new Promise<MockResponse>((resolve) =>
          replies.push((ok) => resolve(ok ? json(200, DEFAULT_SETTINGS) : problem(500, 'INTERNAL', '실패')))
        ),
    });
    const panel = within(await openFromPcMenu(view.user));
    await view.user.click(weekNumberChoice(panel, '숨김'));
    await view.user.click(panel.getByRole('radio', { name: '월요일' }));
    return { ...view, panel, replies };
  };

  it('앞 항목이 실패하고 다른 항목이 저장돼도, 실패한 항목 이름과 안내가 남는다', async () => {
    const { user, panel, replies } = await twoItems();
    replies[0](false);
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent(FAILED));
    await waitFor(() => expect(replies).toHaveLength(2));
    replies[1](true);
    await user.click(panel.getByRole('radio', { name: '30분' })); // 뒤이은 저장까지 끝나도
    await waitFor(() => expect(replies).toHaveLength(3));
    replies[2](true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panel.getByRole('status')).toHaveTextContent(FAILED);
    expect(weekNumberChoice(panel, '표시')).toBeChecked();
    expect(panel.getByRole('radio', { name: '월요일' })).toBeChecked();

    // 실패한 항목을 다시 바꾸면 지난 안내를 지우고, 저장되면 '저장했어요.'
    await user.click(weekNumberChoice(panel, '숨김'));
    expect(panel.getByRole('status')).toBeEmptyDOMElement();
    await waitFor(() => expect(replies).toHaveLength(4));
    replies[3](true);
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent('저장했어요.'));
  });

  it('앞 항목이 늦게 저장된 뒤 다른 항목이 실패하면, 실패 안내가 마지막에 남는다', async () => {
    const { panel, replies } = await twoItems();
    expect(replies).toHaveLength(1);
    replies[0](true);
    await waitFor(() => expect(replies).toHaveLength(2));
    replies[1](false);
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent('주 시작 요일: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.'));
    expect(weekNumberChoice(panel, '숨김')).toBeChecked();
    expect(panel.getByRole('radio', { name: '일요일' })).toBeChecked();
  });

  it('두 항목이 모두 실패하면 두 이름을 함께 알린다', async () => {
    const { panel, replies } = await twoItems();
    replies[0](false);
    await waitFor(() => expect(replies).toHaveLength(2));
    replies[1](false);
    await waitFor(() =>
      expect(panel.getByRole('status')).toHaveTextContent('주차 표시, 주 시작 요일: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.')
    );
  });
});

describe('설정 저장의 응답을 받지 못했을 때 안내 (US-26, D-149, #463)', () => {
  const UNCONFIRMED = '저장 여부를 확인하지 못했어요. 새로고침해서 확인해 주세요.';
  /** 첫 GET은 앱을 열 때, 그다음부터가 다시 읽기 */
  const open = async (reread: () => MockResponse, patch: (body: object) => MockResponse) => {
    const { user, api } = await setup();
    const again = mockApi({
      'PATCH /settings': (req) => patch(req.body as object),
      'GET /settings': reread,
      'GET /schedules': () => json(200, []),
      'GET /todos': () => json(200, []),
      'GET /dday-marks': () => json(200, []),
      'GET /diaries': () => json(200, []),
    });
    expect(api.calls('GET /settings')).toHaveLength(1);
    return { user, api: again, panel: within(await openFromPcMenu(user)) };
  };
  const lost = (): MockResponse => {
    throw new TypeError('Failed to fetch');
  };

  it('다시 읽기도 실패하면 고른 값을 두고 저장 여부 미확인·새로고침을 안내하며, 다른 항목이 저장돼도 남는다', async () => {
    const { user, api, panel } = await open(
      () => problem(500, 'INTERNAL', '실패'),
      (body) => ('showWeekNumbers' in body ? lost() : json(200, DEFAULT_SETTINGS))
    );
    await user.click(weekNumberChoice(panel, '숨김'));
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent(`주차 표시: ${UNCONFIRMED}`));
    expect(weekNumberChoice(panel, '숨김')).toBeChecked();
    await user.click(panel.getByRole('radio', { name: '월요일' }));
    await waitFor(() => expect(api.calls('PATCH /settings')).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(panel.getByRole('status').textContent).toBe(`주차 표시: ${UNCONFIRMED}`); // 저장했다·되돌렸다는 말 없음
    expect(api.calls('GET /settings')).toHaveLength(1);
  });

  it('다시 읽으면 서버 값으로 맞추고, 저장됐다고 단정하지 않는 안내를 보인다', async () => {
    const { user, api, panel } = await open(() => json(200, DEFAULT_SETTINGS), lost);
    await user.click(weekNumberChoice(panel, '숨김'));
    await waitFor(() => expect(panel.getByRole('status').textContent).toBe('주차 표시: 응답이 없어 설정을 다시 불러왔어요. 불러온 때의 값이라 새로고침하면 달라질 수 있어요.'));
    expect(weekNumberChoice(panel, '표시')).toBeChecked();
    expect(api.calls('PATCH /settings')).toHaveLength(1);
    expect(api.calls('GET /settings')).toHaveLength(1);
  });

  it('거절된 항목과 확인하지 못한 항목은 안내를 나눠 함께 보인다', async () => {
    const { user, panel } = await open(
      () => problem(500, 'INTERNAL', '실패'),
      (body) => ('showWeekNumbers' in body ? lost() : problem(400, 'VALIDATION_FAILED', '거절'))
    );
    await user.click(weekNumberChoice(panel, '숨김'));
    await user.click(panel.getByRole('radio', { name: '월요일' }));
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent(`주차 표시: ${UNCONFIRMED}`));
    expect(panel.getByRole('status')).toHaveTextContent('주 시작 요일: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.');
  });
});

describe('설정 화면을 떠난 뒤 온 저장 결과 (US-26, D-149, #521)', () => {
  const FAILED = '설정을 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.';
  const messages = (store: ReturnType<typeof makeStore>) => selectNotices(store.getState()).map((notice) => notice.message);
  type Kind = 'ok' | 'reject' | 'lost';
  /** 주차 숨김을 고른 상태. answer로 저장 답을 준다 */
  const hidden = async (readOk = true, width = 1440) => {
    let answer: (kind: Kind) => void = () => undefined;
    const view = await setup({
      width,
      patch: () =>
        new Promise<MockResponse>((resolve) => {
          answer = (kind) => resolve(kind === 'ok' ? json(200, DEFAULT_SETTINGS) : kind === 'reject' ? problem(400, 'VALIDATION_FAILED', '거절') : json(504));
        }),
      reread: () => (readOk ? json(200, DEFAULT_SETTINGS) : problem(500, 'INTERNAL', '실패')),
    });
    const panel = await openFromPcMenu(view.user);
    await view.user.click(weekNumberChoice(within(panel), '숨김'));
    return { ...view, panel, answer: (kind: Kind) => answer(kind) };
  };
  const close = (user: User) => user.click(screen.getByRole('button', { name: '달력 설정 닫기' }));

  it.each([
    ['거절되면', 'reject', true, FAILED],
    ['다시 불러왔으면', 'lost', true, '응답이 없어 설정을 다시 불러왔어요. 불러온 때의 값이라 새로고침하면 달라질 수 있어요.'],
    ['확인하지 못했으면', 'lost', false, '저장 여부를 확인하지 못했어요. 새로고침해서 확인해 주세요.'],
  ] as const)('저장이 %s 화면 알림으로 알린다', async (_, kind, readOk, message) => {
    const { user, store, answer } = await hidden(readOk);
    await close(user);
    answer(kind);
    await waitFor(() => expect(messages(store)).toEqual([message]));
  });

  it('저장에 성공했으면 떠난 뒤에는 알리지 않는다', async () => {
    const { user, store, answer } = await hidden();
    await close(user);
    answer('ok');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(messages(store)).toEqual([]);
  });

  it('설정 화면이 열려 있으면 화면 안에만 알린다', async () => {
    const { store, panel, answer } = await hidden();
    answer('reject');
    await waitFor(() => expect(within(panel).getByRole('status')).toHaveTextContent('주차 표시: 저장하지 못해'));
    expect(messages(store)).toEqual([]);
  });

  it('닫았다가 답이 오기 전에 다시 열었으면, 새로 연 화면 안에 알린다', async () => {
    const { user, store, answer } = await hidden();
    await close(user);
    const again = await openFromPcMenu(user);
    answer('reject');
    await waitFor(() => expect(within(again).getByRole('status')).toHaveTextContent('주차 표시: 저장하지 못해'));
    expect(messages(store)).toEqual([]);
  });
});

describe('작은 Todo 체크칸 설정 (US-15·26, D-154·155, v1.12, #537)', () => {
  const UNCONFIRMED = '작은 Todo 체크칸: 저장 여부를 확인하지 못했어요. 새로고침해서 확인해 주세요.';
  const FAILED = '작은 Todo 체크칸: 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.';
  /** 이 항목을 모르는 예전 서버의 설정 */
  const { showSmallTodoCheckboxes: _omit, ...rest } = DEFAULT_SETTINGS;
  const LEGACY = rest as Settings;
  const lost = (): MockResponse => {
    throw new TypeError('Failed to fetch');
  };
  const open = async (options: Parameters<typeof setup>[0] = {}) => {
    const view = await setup(options);
    return { ...view, panel: within(await openFromPcMenu(view.user)) };
  };
  const expectHidden = (panel: ReturnType<typeof within>) => expect(panel.queryByRole('group', { name: SMALL })).not.toBeInTheDocument();

  it("'시간표 칸' 다음에 [표시][숨김]과 설명. 숨김을 고르면 이 항목만 PATCH하고 '저장했어요.'", async () => {
    const { user, api, panel } = await open();
    expect(smallChoice(panel, '표시')).toBeChecked();
    expect(panel.getByRole('group', { name: SMALL })).toHaveAccessibleDescription('좁거나 낮은 블록의 작은 체크칸이에요. 숨기면 블록을 눌러 수정 창에서 완료해요.');
    await user.click(smallChoice(panel, '숨김'));
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent('저장했어요.'));
    expect(api.calls('PATCH /settings').map((call) => call.body)).toEqual([{ showSmallTodoCheckboxes: false }]);
    expect(smallChoice(panel, '숨김')).toBeChecked();
  });

  it('서버에 저장된 숨김은 숨김으로 보인다 (누락과 구분)', async () => {
    const { panel } = await open({ settings: { ...DEFAULT_SETTINGS, showSmallTodoCheckboxes: false } });
    expect(smallChoice(panel, '숨김')).toBeChecked();
  });

  it('응답에 항목이 없는 예전 서버면 이 선택란만 없고, 기본값을 서버로 보내지 않는다', async () => {
    const { user, api, panel } = await open({ settings: LEGACY });
    expectHidden(panel);
    await user.click(panel.getByRole('radio', { name: '30분' }));
    await waitFor(() => expect(lastPatch(api)).toEqual({ slotMinutes: 30 }));
    expectHidden(panel);
  });

  it('저장 응답에 항목이 없으면 되돌리고, 실패 안내와 선택란을 남긴다', async () => {
    const { user, panel } = await open({ patch: () => json(200, LEGACY) });
    await user.click(smallChoice(panel, '숨김'));
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent(FAILED));
    expect(smallChoice(panel, '표시')).toBeChecked();
  });

  it.each([
    ['다시 읽기가 실패하면', () => problem(500, 'INTERNAL', '실패')],
    ['다시 읽은 설정에 항목이 없으면', () => json(200, LEGACY)],
  ])('저장 응답이 없고 %s 선택란은 사라져도 확인 안내는 남고, 초점은 제목으로', async (_, reread) => {
    const { user, api, panel } = await open({ patch: lost, reread });
    await user.click(smallChoice(panel, '숨김'));
    await waitFor(() => expect(panel.getByRole('status').textContent).toBe(UNCONFIRMED));
    expectHidden(panel);
    expect(panel.getByRole('heading', { name: '달력 설정' })).toHaveFocus();
    expect(api.calls('PATCH /settings')).toHaveLength(1);
    expect(api.calls('GET /settings')).toHaveLength(2);
  });

  it('함께 확인하던 다른 항목을 다시 읽었어도, 이 항목의 확인 안내를 바꾸지 않는다', async () => {
    const { user, panel } = await open({ patch: lost, reread: () => json(200, LEGACY) });
    await user.click(smallChoice(panel, '숨김'));
    await user.click(panel.getByRole('radio', { name: '월요일' }));
    await waitFor(() => expect(panel.getByRole('status')).toHaveTextContent('주 시작 요일: 응답이 없어 설정을 다시 불러왔어요.'));
    expect(panel.getByRole('status')).toHaveTextContent(UNCONFIRMED);
  });

  it('둘러보기가 아닌 모바일 설정 화면에도 같은 선택란이 있다', async () => {
    const { user } = await setup({ width: 390 });
    await user.click(within(screen.getByRole('banner', { name: '모바일 머리' })).getByRole('button', { name: '설정 및 계정' }));
    await user.click(screen.getByRole('button', { name: '달력 설정' }));
    expect(smallChoice(within(screen.getByRole('dialog', { name: '달력 설정' })), '표시')).toBeChecked();
  });
});
