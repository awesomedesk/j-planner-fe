import { act, renderHook, waitFor } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ddayFixture } from '@/test/ddayFixtures';
import { schedule, todo } from '@/test/fixtures';
import { BOOKS } from '@/test/memoFixtures';
import { json, mockApi, problem, type MockResponse } from '@/test/mockApi';
import { useDdayForm } from '@components/dday/hooks/useDdayForm';
import { useDiaryForm } from '@components/diary/hooks/useDiaryForm';
import { useMemoAutosave } from '@components/memo/hooks/useMemoAutosave';
import { useMemoForm } from '@components/memo/hooks/useMemoForm';
import { useScheduleForm } from '@components/schedule/hooks/useScheduleForm';
import { useTodoForm } from '@components/todo/hooks/useTodoForm';
import { makeStore } from '@store/store';
import { setRequestInterceptor } from '@utils/api';
import { goTo } from '@utils/navigation';

/** 창 닫기·새로고침을 흉내 낸다 → 브라우저 경고를 달라고 했는지 */
const warnsOnClose = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

const render = <T,>(hook: () => T) => {
  const store = makeStore();
  return renderHook(hook, { wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider> });
};

const SCHEDULE = schedule({ id: 1, title: '처음', start: '2026-09-25T10:00:00', end: '2026-09-25T11:00:00' });
const TODO = todo({ id: 1, title: '처음' });
const DDAY = ddayFixture({ id: 1, title: '처음' });
const MEMO = { ...BOOKS, id: 1, title: '처음' };
const DIARY = { date: '2026-09-25', content: '처음', createdAt: '2026-09-25T10:00:00', updatedAt: '2026-09-25T10:00:00' };

/** 저장에 성공하면 창이 닫히는 입력은 테스트에서도 닫는다 */
interface Form {
  useForm: (close: () => void) => { type: (value: string) => void; save: () => Promise<unknown> };
  route: string;
  saved: unknown;
}

const FORMS: Record<string, Form> = {
  일기: {
    useForm: () => {
      const contentRef = useRef<HTMLTextAreaElement>(null);
      const form = useDiaryForm(DIARY.date, DIARY, { contentRef });
      return { type: form.change, save: () => form.save(document.body) };
    },
    route: 'PUT /diaries/2026-09-25',
    saved: { ...DIARY, content: '바꿈' },
  },
  '메모 창': {
    useForm: () => {
      const form = useMemoForm({ initialMemo: MEMO });
      return { type: (value) => form.setField('title', value), save: form.handleSubmit };
    },
    route: 'PATCH /memos/:id',
    saved: { ...MEMO, title: '바꿈' },
  },
  '사이드바 메모': {
    useForm: () => {
      const form = useMemoAutosave({ memo: MEMO, onSaved: () => undefined, onDeleted: () => undefined });
      return { type: (value) => form.setField('title', value), save: form.saveNow };
    },
    route: 'PATCH /memos/:id',
    saved: { ...MEMO, title: '바꿈' },
  },
  일정: {
    useForm: (close) => {
      const form = useScheduleForm({ target: { mode: 'edit', schedule: SCHEDULE }, onSaved: close });
      return { type: (value) => form.setField('title', value), save: form.handleSubmit };
    },
    route: 'PATCH /schedules/:id',
    saved: { ...SCHEDULE, title: '바꿈' },
  },
  Todo: {
    useForm: (close) => {
      const form = useTodoForm({ target: { mode: 'edit', todo: TODO }, onSaved: close });
      return { type: (value) => form.setField('title', value), save: form.handleSubmit };
    },
    route: 'PATCH /todos/:id',
    saved: { ...TODO, title: '바꿈' },
  },
  'D-Day': {
    useForm: (close) => {
      const form = useDdayForm({ target: { mode: 'edit', dday: DDAY }, onSaved: close });
      return { type: (value) => form.update({ title: value }), save: form.handleSubmit };
    },
    route: 'PATCH /ddays/:id',
    saved: { ...DDAY, title: '바꿈' },
  },
};

const openForm = (name: string, respond: () => MockResponse | Promise<MockResponse> = () => problem(500, 'INTERNAL_ERROR', '오류')) => {
  const { useForm, route } = FORMS[name];
  mockApi({
    [route]: respond,
    'GET /auth/csrf': () => json(204),
    // 저장하기 직전에 다시 읽는다 (D-166)
    'GET /diaries/2026-09-25': () => json(200, DIARY),
    'GET /diaries': () => json(200, []),
  });
  const box: { close: () => void } = { close: () => undefined };
  const view = render(() => useForm(() => box.close()));
  box.close = view.unmount;
  return view;
};

afterEach(() => {
  setRequestInterceptor(null);
  window.dispatchEvent(new Event('pageshow'));
  vi.restoreAllMocks();
});

describe.each(Object.keys(FORMS))('저장하지 않은 글이 있으면 창을 닫기 전에 경고 — %s (D-142, #502)', (name) => {
  it('바꾼 게 없으면 안 뜨고, 바꾸면 뜨고, 원래 값으로 되돌리면 안 뜬다', () => {
    const { result } = openForm(name);
    expect(warnsOnClose()).toBe(false);
    act(() => result.current.type('바꿈'));
    expect(warnsOnClose()).toBe(true);
    act(() => result.current.type('처음'));
    expect(warnsOnClose()).toBe(false);
  });

  it('저장 중에는 뜨고, 저장에 성공하면 안 뜬다', async () => {
    let respond: (response: MockResponse) => void = () => undefined;
    const { result } = openForm(name, () => new Promise((resolve) => (respond = resolve)));
    act(() => result.current.type('바꿈'));
    let saving: Promise<unknown> = Promise.resolve();
    act(() => {
      saving = result.current.save();
    });
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([, init]) => (init?.method ?? 'GET') !== 'GET')).toBe(true));
    expect(warnsOnClose()).toBe(true);
    await act(async () => {
      respond(json(200, FORMS[name].saved));
      await saving;
    });
    expect(warnsOnClose()).toBe(false);
  });

  it('저장에 실패하면 계속 뜬다', async () => {
    const { result } = openForm(name);
    act(() => result.current.type('바꿈'));
    await act(async () => {
      await result.current.save();
    });
    expect(warnsOnClose()).toBe(true);
  });

  it('입력을 취소해(창이 닫혀) 사라지면 안 뜬다', async () => {
    const { result, unmount } = openForm(name, () => json(200, FORMS[name].saved));
    act(() => result.current.type('바꿈'));
    unmount();
    // 사이드바 메모는 취소가 없고 접으면 저장한다 (D-058) → 저장이 끝난 뒤 안 뜬다
    await waitFor(() => expect(warnsOnClose()).toBe(false));
  });
});

describe('경고가 앱의 다른 동작을 막지 않는다 (D-142, #502)', () => {
  it('사이드바 메모를 고친 채 접으면 저장이 끝날 때까지는 뜬다', async () => {
    let respond: (response: MockResponse) => void = () => undefined;
    const { result, unmount } = openForm('사이드바 메모', () => new Promise((resolve) => (respond = resolve)));
    act(() => result.current.type('바꿈'));
    unmount();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/memos/'))).toBe(true));
    expect(warnsOnClose()).toBe(true);
    respond(json(200, FORMS['사이드바 메모'].saved));
    await waitFor(() => expect(warnsOnClose()).toBe(false));
  });

  it("'시간 지정'을 켠 채 연 Todo는 열기만 했으면 안 뜨고, 더 바꾸면 뜬다 (US-18)", () => {
    mockApi({});
    const { result } = render(() => useTodoForm({ target: { mode: 'edit', todo: TODO, withTime: true } }));
    expect(result.current.isDirty).toBe(true);
    expect(warnsOnClose()).toBe(false);
    act(() => result.current.setField('title', '바꿈'));
    expect(warnsOnClose()).toBe(true);
  });

  it("빠른 추가에서 쓴 제목을 '자세히 입력'으로 넘겨받으면 바로 뜬다 (US-10)", () => {
    mockApi({});
    render(() => useScheduleForm({ target: { mode: 'create', baseDate: '2026-09-25', draft: { title: '쓰던 제목' } } }));
    expect(warnsOnClose()).toBe(true);
  });

  it('로그아웃·탈퇴·세션 만료·구글 로그인처럼 앱이 화면을 옮길 때(goTo)는 안 뜬다. 뒤로 돌아오면 다시 뜬다', () => {
    const { result } = openForm('일기');
    act(() => result.current.type('바꿈'));
    // jsdom은 페이지 이동을 하지 않고 콘솔에만 알린다
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    goTo('/login');
    expect(warnsOnClose()).toBe(false);
    window.dispatchEvent(new Event('pageshow'));
    expect(warnsOnClose()).toBe(true);
  });

  it('둘러보기(/demo)는 저장할 수 없는 예시라 안 뜬다', () => {
    const { result } = openForm('일정');
    setRequestInterceptor(() => Promise.resolve([]));
    act(() => result.current.type('바꿈'));
    expect(warnsOnClose()).toBe(false);
  });
});
