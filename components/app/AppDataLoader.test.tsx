import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { useAppSelector } from '@/app/hooks';
import Home from '@/app/(site)/page';
import { DEFAULT_SETTINGS, fetchSettings } from '@store/slices/settingsSlice';
import { makeStore } from '@store/store';
import { LAST_VIEW_KEY } from '@utils/storage/lastViewStorage';

import AppDataLoader from './AppDataLoader';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0));
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

const load = (startView: (typeof DEFAULT_SETTINGS)['startView']) => {
  mockApi({ 'GET /categories': () => json(200, CATEGORIES), 'GET /settings': () => json(200, { ...DEFAULT_SETTINGS, startView }) });
  return renderWithStore(<AppDataLoader />);
};

describe('앱을 열면 설정의 처음 화면으로 (US-27, D-029·030)', () => {
  it('주간이면 주간으로 시작', async () => {
    const { store } = load('WEEK');
    await waitFor(() => expect(store.getState().calendar.viewMode).toBe('WEEK'));
  });

  it("'마지막에 본 화면'이면 이 브라우저에 기억한 보기 (3일도)", async () => {
    localStorage.setItem(LAST_VIEW_KEY, 'THREE_DAY');
    const { store } = load('LAST');
    await waitFor(() => expect(store.getState().settings.status).toBe('loaded'));
    expect(store.getState().calendar.viewMode).toBe('THREE_DAY');
  });

  it('기억한 보기가 없으면 월간', async () => {
    const { store } = load('LAST');
    await waitFor(() => expect(store.getState().settings.status).toBe('loaded'));
    expect(store.getState().calendar.viewMode).toBe('MONTH');
  });
});

describe('설정을 받기 전에는 화면을 그리지 않는다 (#443 PO 8083760247 — 일요일 시작이 잠깐 보이던 것)', () => {
  /** 그릴 때마다의 주 시작·보기를 남긴다 */
  const seen: string[] = [];
  function Probe() {
    const text = useAppSelector((state) => `${state.settings.value.weekStartDay} ${state.calendar.viewMode}`);
    seen.push(text);
    return <p>{text}</p>;
  }
  beforeEach(() => void (seen.length = 0));

  const slowSettings = (answer: () => ReturnType<typeof json>) => {
    let release = () => {};
    const wait = new Promise<void>((resolve) => (release = resolve));
    mockApi({ 'GET /categories': () => json(200, CATEGORIES), 'GET /settings': () => wait.then(answer) });
    return () => release();
  };

  it('받은 뒤 처음부터 저장한 주 시작·처음 화면으로만 그린다', async () => {
    const release = slowSettings(() => json(200, { ...DEFAULT_SETTINGS, weekStartDay: 'MON', startView: 'WEEK' }));
    const { store } = renderWithStore(<AppDataLoader><Probe /></AppDataLoader>);
    await waitFor(() => expect(store.getState().category.status).toBe('succeeded'));
    expect(seen).toEqual([]);
    release();
    expect(await screen.findByText('MON WEEK')).toBeInTheDocument();
    expect(new Set(seen)).toEqual(new Set(['MON WEEK']));
  });

  it('못 받으면 기본값으로 그린다 (화면이 막히지 않게)', async () => {
    const release = slowSettings(() => problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.'));
    renderWithStore(<AppDataLoader><Probe /></AppDataLoader>);
    expect(seen).toEqual([]);
    release();
    expect(await screen.findByText('SUN MONTH')).toBeInTheDocument();
  });

  it('이미 받아 둔 설정이 있으면(내 계정에서 돌아옴) 기다리지 않고 바로 그린다', async () => {
    mockApi({ 'GET /categories': () => json(200, CATEGORIES), 'GET /settings': () => json(200, { ...DEFAULT_SETTINGS, weekStartDay: 'MON' }) });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    renderWithStore(<AppDataLoader><Probe /></AppDataLoader>, { store });
    expect(seen[0]).toBe('MON MONTH');
  });

  it('첫 화면 `/`: 설정을 받기 전에는 달력이 없다가, 월요일 시작 달력으로 나온다', async () => {
    let release = () => {};
    const wait = new Promise<void>((resolve) => (release = resolve));
    const api = mockApi({
      'GET /auth/csrf': () => json(204),
      'GET /me': () => json(200, { email: 'qa-fe@example.com', name: '검수', hasPassword: true, loginMethods: ['EMAIL'] }),
      'GET /categories': () => json(200, CATEGORIES),
      'GET /settings': () => wait.then(() => json(200, { ...DEFAULT_SETTINGS, weekStartDay: 'MON' })),
      'GET /schedules': () => json(200, []),
      'GET /todos': () => json(200, []),
      'GET /memos': () => json(200, []),
      'GET /ddays': () => json(200, []),
      'GET /dday-marks': () => json(200, []),
      'GET /diaries': () => json(200, []),
    });
    renderWithStore(<Home />);
    await waitFor(() => expect(api.calls('GET /settings')).toHaveLength(1));
    expect(screen.queryByLabelText('월간 달력')).not.toBeInTheDocument();
    release();
    expect(await screen.findByLabelText('월간 달력')).toBeInTheDocument();
    // 요청은 달력이 그려진 바로 다음에 나가므로 기다린다
    await waitFor(() => expect(api.calls('GET /schedules')).not.toHaveLength(0));
    // 일요일 시작(8/30~) 범위로는 한 번도 묻지 않는다
    expect(api.calls('GET /schedules').map((call) => call.query.get('from')?.slice(0, 10))).toEqual(['2026-08-31']);
  });
});
