import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Privacy from '@/app/(site)/privacy/page';
import Terms from '@/app/(site)/terms/page';
import NoticeCenter from '@components/notice/NoticeCenter';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import type { PolicyBlock, PolicyText, PolicyVersion } from '@utils/content/publicDocs';
import { formatEffectiveDate, pickPolicy, POLICY_VERSIONS } from '@utils/content/publicDocs';
import { goTo } from '@utils/navigation';

import AboutPage from './AboutPage';
import ContactPage from './ContactPage';
import HomeGate from './HomeGate';
import PolicyDocument, { POLICY_TITLE_ID } from './PolicyDocument';
import PolicyLinks from './PolicyLinks';
import PublicFooter from './PublicFooter';
import PublicShell from './PublicShell';

vi.mock('@utils/navigation', () => ({ goTo: vi.fn(), currentPath: () => window.location.pathname + window.location.search }));

const ME = { email: 'qa-fe@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] };
const NOT_LOGGED_IN = () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요');

const p = (text: PolicyText): PolicyBlock => ({ type: 'paragraph', text });

/** 테스트용 판 (실제 문안 아님) — 이 저장소는 공개라 기획 34 문서의 초안 문구를 옮기지 않는다 (#494) */
const VERSIONS: PolicyVersion[] = [
  { version: 1, effectiveDate: '2026-12-01', sections: [{ id: 'old', heading: '옛 조항', body: [p('옛 문단')] }] },
  {
    version: 2,
    effectiveDate: '2027-01-15',
    sections: [
      { id: 'service', heading: '서비스', body: [p('첫 문단'), p('둘째 문단')] },
      { id: 'contact', heading: '문의', body: [p('문의 문단')] },
    ],
  },
];

beforeEach(() => vi.mocked(goTo).mockClear());
afterEach(() => window.history.replaceState(null, '', '/'));

describe('메인 / — 로그인 여부로 나뉨 (US-39 AC1, 06 SITE-01)', () => {
  const openHome = () => {
    window.history.replaceState(null, '', '/');
    return renderWithStore(
      <HomeGate>
        <p>달력 화면</p>
      </HomeGate>
    );
  };

  it('로그인 안 했으면 소개 + [시작하기]→/signup · [로그인]→/login · [둘러보기]→/demo, 로그인 화면으로 보내지 않는다', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openHome();
    expect(await screen.findByRole('heading', { level: 1, name: '일정과 할 일을 한눈에' })).toBeInTheDocument();
    expect(screen.getByText('시간표로 하루를 계획하고, Todo와 기록을 함께 관리해요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '시작하기' })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: '둘러보기' })).toHaveAttribute('href', '/demo');
    expect(screen.queryByText('달력 화면')).not.toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('로그인했으면 기존 달력', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': () => json(200, ME) });
    openHome();
    expect(await screen.findByText('달력 화면')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '시작하기' })).not.toBeInTheDocument();
  });

  it('메인 아래에 공통 링크 (소개·문의·이용약관·개인정보처리방침)', async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    openHome();
    const footer = within(await screen.findByRole('contentinfo'));
    expect(footer.getByRole('link', { name: '소개' })).toHaveAttribute('href', '/about');
    expect(footer.getByRole('link', { name: '문의' })).toHaveAttribute('href', '/contact');
    expect(footer.getByRole('button', { name: '이용약관' })).toBeInTheDocument();
    expect(footer.getByRole('button', { name: '개인정보처리방침' })).toBeInTheDocument();
  });
});

describe('약관·처리방침 링크 (US-39 AC2, 06 공개 화면 — 승인 전에는 점선)', () => {
  it('승인된 판이 없으면 점선 자리 — 누르면 "준비 중이에요" (화면을 열지 않음)', async () => {
    const { user } = renderWithStore(
      <>
        <PolicyLinks />
        <NoticeCenter />
      </>
    );
    await user.click(screen.getByRole('button', { name: '이용약관' }));
    expect(await screen.findByRole('status')).toHaveTextContent('준비 중이에요');
    expect(screen.queryByRole('link', { name: '이용약관' })).not.toBeInTheDocument();
  });

  it('승인된 판을 넣으면 같은 링크가 /terms·/privacy로 열린다 (화면마다 복사본 없음)', () => {
    renderWithStore(<PolicyLinks versions={{ terms: VERSIONS, privacy: VERSIONS }} />);
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy');
  });

  it('공통 아래 줄(footer)도 같은 링크를 쓴다', () => {
    renderWithStore(<PublicFooter versions={{ terms: VERSIONS, privacy: [] }} />);
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
    expect(footer.getByRole('button', { name: '개인정보처리방침' })).toBeInTheDocument();
  });
});

describe('약관·처리방침 화면 /terms·/privacy (US-39, 06 SITE-06·07)', () => {
  it('승인된 판이 없으면 제목 + "아직 공개 전이에요…"만 — 골격·TODO·가짜 조항 없음', () => {
    renderWithStore(<PolicyDocument kind="terms" versions={[]} />);
    expect(screen.getByRole('heading', { level: 1, name: '이용약관' })).toBeInTheDocument();
    expect(screen.getByText('아직 공개 전이에요. 확정되면 이곳에 올려요.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/TODO|시행일/);
  });

  it('판이 있으면 제목·시행일·목차(본문으로 이동)·본문·이전 판 링크', () => {
    renderWithStore(<PolicyDocument kind="privacy" versions={VERSIONS} />);
    expect(screen.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeInTheDocument();
    expect(screen.getByText('시행일 2027년 1월 15일 · 2판')).toBeInTheDocument();
    const toc = within(screen.getByRole('navigation', { name: '목차' }));
    expect(toc.getByRole('link', { name: '서비스' })).toHaveAttribute('href', '#service');
    expect(screen.getByRole('heading', { level: 2, name: '서비스' })).toHaveAttribute('id', 'service');
    expect(screen.getByText('둘째 문단')).toBeInTheDocument();
    const previous = within(screen.getByRole('navigation', { name: '다른 판 보기' }));
    expect(previous.getByRole('link', { name: /2026년 12월 1일/ })).toHaveAttribute('href', '/privacy?version=1');
  });

  it('?version=1이면 그 판, 모르는 번호면 최신 판', () => {
    expect(pickPolicy(VERSIONS, '1')?.version).toBe(1);
    expect(pickPolicy(VERSIONS, '9')?.version).toBe(2);
    expect(pickPolicy(VERSIONS, null)?.version).toBe(2);
    expect(pickPolicy([], '1')).toBeNull();
    expect(formatEffectiveDate('2027-01-15')).toBe('2027년 1월 15일');
  });

  it('공개 문서는 로그인 확인·회원 API를 부르지 않는다', () => {
    const api = mockApi({});
    renderWithStore(<PolicyDocument kind="terms" versions={VERSIONS} />);
    expect(api.all()).toHaveLength(0);
  });
});

/** 표·목록·굵은 글씨·코드·도입문이 든 판 (가짜 문구) */
const RICH: PolicyVersion = {
  version: 1,
  effectiveDate: '2027-01-15',
  intro: ['예시 도입문이에요.'],
  contactSectionId: 's3',
  sections: [
    {
      id: 's1',
      heading: '1. 예시 표',
      body: [
        {
          type: 'table',
          columns: ['언제', '항목', '기간'],
          rows: [
            ['가입', '예시 항목 가', '하루'],
            [[{ code: '__example' }], '예시 항목 나', '이틀'],
          ],
        },
        p('표 아래 문단'),
      ],
    },
    {
      id: 's2',
      heading: '2. 예시 목록',
      body: [{ type: 'list', items: [[{ strong: '굵은 말' }, ': 설명이에요.'], '<b>글자 그대로</b>'] }],
    },
    {
      id: 's3',
      heading: '3. 예시 연락처',
      body: [{ type: 'table', columns: ['맡기는 곳', '맡기는 일'], rows: [['예시 업체', '예시 업무']] }],
    },
  ],
};

describe('약관·처리방침 문서 화면 — 표와 긴 글 (US-39, #494 · 시안 e5efa2b)', () => {
  const openRich = () => renderWithStore(<PolicyDocument kind="privacy" versions={[RICH]} />);

  it('도입문은 목차보다 앞에 나온다', () => {
    openRich();
    const intro = screen.getByText('예시 도입문이에요.');
    const toc = screen.getByRole('navigation', { name: '목차' });
    expect(intro.compareDocumentPosition(toc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('목차는 번호 없는 목록이라 제목의 번호와 겹치지 않는다', () => {
    openRich();
    const toc = screen.getByRole('navigation', { name: '목차' });
    expect(toc.querySelector('ol')).toBeNull();
    expect(within(toc).getByRole('list').className).not.toMatch(/list-decimal/);
    expect(within(toc).getAllByRole('link').map((a) => a.textContent)).toEqual(['1. 예시 표', '2. 예시 목록', '3. 예시 연락처']);
  });

  it('표는 항목 제목을 이름으로 갖고, 모양이 바뀌어도 남도록 역할을 적어 둔다', () => {
    openRich();
    const table = screen.getByRole('table', { name: '1. 예시 표' });
    const inTable = within(table);
    expect(inTable.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['언제', '항목', '기간']);
    expect(inTable.getAllByRole('row')).toHaveLength(3);
    expect(inTable.getByRole('rowheader', { name: '가입' })).toBeInTheDocument();
    expect(inTable.getByRole('cell', { name: '하루' })).toBeInTheDocument();
    expect(table).toHaveAttribute('role', 'table');
    for (const [selector, role] of [['thead, tbody', 'rowgroup'], ['tr', 'row'], ['thead th', 'columnheader'], ['tbody th', 'rowheader'], ['td', 'cell']]) {
      const cells = [...table.querySelectorAll(selector)];
      expect(cells.length, selector).toBeGreaterThan(0);
      for (const cell of cells) expect(cell, selector).toHaveAttribute('role', role);
    }
  });

  it('3열 이상 표는 카드용 열 이름을 칸마다 두되 화면 읽기에서는 겹쳐 읽지 않고, 2열 표에는 두지 않는다', () => {
    openRich();
    const labels = [...screen.getByRole('table', { name: '1. 예시 표' }).querySelectorAll('tbody [aria-hidden="true"]')];
    expect(labels.map((l) => l.textContent)).toEqual(['언제', '항목', '기간', '언제', '항목', '기간']);
    expect(screen.getByRole('table', { name: '3. 예시 연락처' }).querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
  });

  it('목록·굵은 글씨·코드를 보여 주고 HTML은 글자 그대로 나온다', () => {
    openRich();
    const section = within(screen.getByRole('region', { name: '2. 예시 목록' }));
    expect(section.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['굵은 말: 설명이에요.', '<b>글자 그대로</b>']);
    expect(section.getByText('굵은 말').tagName).toBe('STRONG');
    expect(screen.getByText('__example').tagName).toBe('CODE');
  });

  it("항목 끝 '목차로'는 목차 제목으로 가고, 이동할 제목들은 초점을 받을 수 있다", () => {
    openRich();
    const back = screen.getByRole('link', { name: '목차로 (2. 예시 목록에서)' });
    const toc = screen.getByRole('heading', { level: 2, name: '목차' });
    expect(back).toHaveAttribute('href', `#${toc.id}`);
    for (const heading of [toc, screen.getByRole('heading', { level: 2, name: '2. 예시 목록' })]) expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('문의: 판에 적힌 연락처 항목과 문의 화면으로 간다, 항목을 안 적은 판은 문의 화면만', () => {
    const view = openRich();
    const contact = within(screen.getByRole('complementary', { name: '문의' }));
    expect(contact.getByRole('link', { name: '3. 예시 연락처 항목의 연락처 보기' })).toHaveAttribute('href', '#s3');
    expect(contact.getByRole('link', { name: '문의 화면으로 이동' })).toHaveAttribute('href', '/contact');
    view.unmount();
    renderWithStore(<PolicyDocument kind="privacy" versions={VERSIONS} />);
    expect(within(screen.getByRole('complementary', { name: '문의' })).getAllByRole('link')).toHaveLength(1);
  });

  it('이전 판을 볼 때만 안내와 [최신 판 보기], 판이 하나면 다른 판 목록이 없다', () => {
    const old = renderWithStore(<PolicyDocument kind="privacy" versions={VERSIONS} version="1" />);
    expect(screen.getByText('이전 판을 보고 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '최신 판 보기' })).toHaveAttribute('href', '/privacy');
    old.unmount();
    openRich();
    expect(screen.queryByText('이전 판을 보고 있어요.')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '다른 판 보기' })).not.toBeInTheDocument();
  });

  it("'본문 바로가기'는 약관·처리방침에만 — 첫 Tab, 문서 제목으로 간다", async () => {
    const { user, unmount } = renderWithStore(
      <PublicShell skipTo={POLICY_TITLE_ID}>
        <PolicyDocument kind="terms" versions={[]} />
      </PublicShell>
    );
    await user.tab();
    const skip = screen.getByRole('link', { name: '본문 바로가기' });
    expect(skip).toHaveFocus();
    const title = screen.getByRole('heading', { level: 1, name: '이용약관' });
    expect(skip).toHaveAttribute('href', `#${title.id}`);
    expect(title).toHaveAttribute('tabindex', '-1');
    unmount();
    renderWithStore(<ContactPage />);
    expect(screen.queryByRole('link', { name: '본문 바로가기' })).not.toBeInTheDocument();
  });

  it.each([
    ['/terms', Terms, '이용약관'],
    ['/privacy', Privacy, '개인정보처리방침'],
  ])("승인된 판은 아직 비어 있어 실제 %s에는 '아직 공개 전이에요'만 보인다", async (_path, Page, title) => {
    expect(POLICY_VERSIONS).toEqual({ terms: [], privacy: [] });
    renderWithStore(await Page({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '본문 바로가기' })).toBeInTheDocument();
    expect(screen.getByText('아직 공개 전이에요. 확정되면 이곳에 올려요.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '목차' })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/초안|시행일|〔/);
  });
});

describe('문의 /contact (US-39, 06 SITE-02)', () => {
  it('승인된 메일이 없으면 메일 주소 자리 없이 안내만, 비밀번호·인증 링크를 보내지 말라는 안내', () => {
    const api = mockApi({});
    renderWithStore(<ContactPage email={null} />);
    expect(screen.getByRole('heading', { level: 1, name: '문의' })).toBeInTheDocument();
    expect(screen.getByText('문의 메일은 정해지면 이곳에 알려 드려요.')).toBeInTheDocument();
    expect(screen.getByText(/비밀번호나 인증 링크는 보내지 마세요/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /@/ })).not.toBeInTheDocument();
    expect(api.all()).toHaveLength(0);
  });

  it('승인된 메일이 있으면 mailto 링크', () => {
    renderWithStore(<ContactPage email="help@example.com" />);
    expect(screen.getByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com');
  });
});

describe('소개 /about (US-39, 06 SITE-04)', () => {
  it('일정·Todo·시간 배치·D-Day·일기·메모 소개 + "예시" 표시 + [시작하기]·[둘러보기], 회원 API 없음', () => {
    const api = mockApi({});
    renderWithStore(<AboutPage />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    for (const name of ['일정', 'Todo', '시간 배치', 'D-Day', '일기', '메모']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getAllByText('예시').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: '시작하기' })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: '둘러보기' })).toHaveAttribute('href', '/demo');
    expect(document.body.textContent).not.toMatch(/영구 무료|완전 삭제/);
    expect(api.all()).toHaveLength(0);
  });

  it.each([
    ['IBM Plex Sans KR', '/fonts/ibm-plex-sans-kr/1.1.0/LICENSE.txt'],
    ['Google Sans', '/fonts/google-sans/14.000/OFL.txt'],
  ])('%s 라이선스 링크는 이름만 들어도 어느 글꼴인지 알고, 보이는 문구는 그대로 (US-44, #528)', (font, href) => {
    renderWithStore(<AboutPage />);
    const link = screen.getByRole('link', { name: `SIL Open Font License 1.1 (${font})` });
    expect(link).toHaveAttribute('href', href);
    expect(link).toHaveTextContent(/^SIL Open Font License 1\.1$/);
  });
});

describe("공개 공통 헤더 로고 J's Planner (D-107, #361 · 06 공개 공통 헤더)", () => {
  it("메인·소개·문의 위 로고는 J's Planner → / (J의 계획 아님)", async () => {
    mockApi({ 'GET /auth/csrf': () => json(204), 'GET /me': NOT_LOGGED_IN });
    window.history.replaceState(null, '', '/');
    const home = renderWithStore(
      <HomeGate>
        <p>달력 화면</p>
      </HomeGate>
    );
    expect(await screen.findByRole('link', { name: "J's Planner" })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: 'J의 계획' })).not.toBeInTheDocument();
    home.unmount();
    for (const Page of [AboutPage, ContactPage]) {
      const view = renderWithStore(<Page />);
      expect(screen.getByRole('link', { name: "J's Planner" })).toHaveAttribute('href', '/');
      expect(screen.queryByRole('link', { name: 'J의 계획' })).not.toBeInTheDocument();
      view.unmount();
    }
  });
});
