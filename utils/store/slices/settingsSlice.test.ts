import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Settings } from '@/types/api';
import { json, mockApi, problem } from '@/test/mockApi';
import { createDemoBackend, installDemoMode } from '@utils/api/demo/demoBackend';
import { buildDemoData } from '@utils/api/demo/demoData';
import { makeStore } from '@store/store';

import { selectNotices } from './noticeSlice';
import { selectColorTheme, selectDarkMode } from './themeSlice';
import { DEFAULT_SETTINGS, fetchSettings, saveSettings, saveSettingsQuietly, selectSettings, selectSidebarItems } from './settingsSlice';

afterEach(() => installDemoMode(null));

const SERVER: Settings = {
  ...DEFAULT_SETTINGS,
  sidebarOpen: false,
  sidebarItems: [
    { type: 'MEMO', visible: true },
    { type: 'TODO', visible: true },
    { type: 'DDAY', visible: false },
    { type: 'DIARY', visible: true },
  ],
};

describe('설정 store (08 §9 /settings, US-21·26)', () => {
  it('처음엔 기본값 (D-024: 일요일 시작·월간·24시간·1시간 칸·주차 표시(D-130)·라이트·녹색·사이드바 열림·네 섹션 모두 표시)', () => {
    expect(selectSettings(makeStore().getState())).toEqual({
      weekStartDay: 'SUN',
      startView: 'MONTH',
      timeFormat: '24H',
      slotMinutes: 60,
      showWeekNumbers: true,
      darkMode: false,
      colorTheme: 'GREEN',
      sidebarOpen: true,
      sidebarItems: [
        { type: 'TODO', visible: true },
        { type: 'DDAY', visible: true },
        { type: 'DIARY', visible: true },
        { type: 'MEMO', visible: true },
      ],
    });
  });

  it('GET /settings 를 받아 그대로 쓴다', async () => {
    mockApi({ 'GET /settings': () => json(200, SERVER) });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    expect(selectSettings(store.getState())).toEqual(SERVER);
  });

  it('읽기에 실패하면 기본값을 그대로 쓰고 짧게 알린다', async () => {
    mockApi({ 'GET /settings': () => problem(500, 'INTERNAL', '잠시 후 다시') });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    expect(selectSettings(store.getState())).toEqual(DEFAULT_SETTINGS);
    expect(selectNotices(store.getState())).toHaveLength(1);
  });

  it('바꾸면 화면에 먼저 반영하고, 바뀐 항목만 PATCH (SET-05). 사이드바 항목은 4개 전체', async () => {
    const api = mockApi({ 'PATCH /settings': (req) => json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) }) });
    const store = makeStore();
    const items = [...DEFAULT_SETTINGS.sidebarItems].reverse();
    const pending = store.dispatch(saveSettings({ sidebarItems: items }));
    expect(selectSidebarItems(store.getState())).toEqual(items); // 응답 전에 이미
    await pending;
    expect(api.calls('PATCH /settings')).toHaveLength(1);
    expect(api.calls('PATCH /settings')[0].body).toEqual({ sidebarItems: items });
  });

  it('저장에 실패하면 그 항목만 이전 값으로 되돌리고 알린다', async () => {
    mockApi({ 'PATCH /settings': () => problem(400, 'VALIDATION_FAILED', '잘못된 값') });
    const store = makeStore();
    await store.dispatch(saveSettings({ sidebarOpen: false }));
    expect(selectSettings(store.getState()).sidebarOpen).toBe(true);
    expect(selectNotices(store.getState()).at(-1)?.message).toBe('설정을 저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.');
  });

  it('실패한 요청 뒤에 같은 항목을 또 바꿨으면 되돌리지 않는다 (마지막 값이 이김)', async () => {
    let fail: (v: ReturnType<typeof problem>) => void = () => undefined;
    let call = 0;
    mockApi({
      'PATCH /settings': (req) => {
        call += 1;
        if (call === 1) return new Promise((resolve) => (fail = resolve));
        return json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) });
      },
    });
    const store = makeStore();
    const first = store.dispatch(saveSettings({ sidebarOpen: false }));
    const second = store.dispatch(saveSettings({ sidebarOpen: true }));
    await vi.waitFor(() => expect(call).toBe(1));
    fail(problem(500, 'INTERNAL', '실패'));
    await Promise.all([first, second]);
    expect(call).toBe(2);
    expect(selectSettings(store.getState()).sidebarOpen).toBe(true);
  });

  it('둘러보기에서는 바꾸지 않고 요청도 보내지 않는다 (D-093)', async () => {
    const api = mockApi({});
    let blocked = 0;
    installDemoMode(createDemoBackend(buildDemoData(new Date(2026, 10, 26)), () => (blocked += 1)));
    const store = makeStore();
    await store.dispatch(saveSettings({ sidebarOpen: false }));
    expect(selectSettings(store.getState()).sidebarOpen).toBe(true);
    expect(blocked).toBe(1);
    expect(api.calls('PATCH /settings')).toHaveLength(0);
  });

  it('다크 모드·색 테마는 받은 설정과 바꾼 값을 화면 테마에 바로 반영한다 (D-024, SET-05)', async () => {
    mockApi({
      'GET /settings': () => json(200, { ...DEFAULT_SETTINGS, darkMode: true, colorTheme: 'BROWN' }),
      'PATCH /settings': (req) => json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) }),
    });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    expect(selectDarkMode(store.getState())).toBe(true);
    expect(selectColorTheme(store.getState())).toBe('BROWN');
    await store.dispatch(saveSettings({ colorTheme: 'GRAY', darkMode: false }));
    expect(selectColorTheme(store.getState())).toBe('GRAY');
    expect(selectDarkMode(store.getState())).toBe(false);
  });

  it('실패해 되돌리면 테마도 되돌아간다', async () => {
    mockApi({ 'PATCH /settings': () => problem(500, 'INTERNAL', '실패') });
    const store = makeStore();
    await store.dispatch(saveSettings({ darkMode: true }));
    expect(selectDarkMode(store.getState())).toBe(false);
  });

  it("달력 설정 패널용 saveSettingsQuietly: 결과('saved'·'failed'·'blocked')를 돌려주고, 안내는 패널이 하므로 알림을 띄우지 않는다", async () => {
    let fail = false;
    mockApi({ 'PATCH /settings': (req) => (fail ? problem(500, 'INTERNAL', '실패') : json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) })) });
    const store = makeStore();
    expect(await store.dispatch(saveSettingsQuietly({ weekStartDay: 'MON' })).unwrap()).toBe('saved');
    fail = true;
    expect(await store.dispatch(saveSettingsQuietly({ slotMinutes: 30 })).unwrap()).toBe('failed');
    expect(selectSettings(store.getState()).slotMinutes).toBe(60);
    expect(selectNotices(store.getState())).toHaveLength(0);
    installDemoMode(createDemoBackend(buildDemoData(new Date(2026, 10, 26)), () => undefined));
    expect(await store.dispatch(saveSettingsQuietly({ slotMinutes: 30 })).unwrap()).toBe('blocked');
  });
});

describe('설정을 응답 전에 연달아 바꿀 때 (SET-05, D-136, #463)', () => {
  type Reply = { body: unknown; ok: () => void; fail: () => void };
  /** 답을 손으로 주는 서버. saved = 요청을 처리한 순서대로 남은 값 */
  const manualServer = () => {
    const replies: Reply[] = [];
    let saved: Settings = { ...DEFAULT_SETTINGS };
    mockApi({
      'PATCH /settings': (req) =>
        new Promise((resolve) =>
          replies.push({
            body: req.body,
            ok: () => {
              saved = { ...saved, ...(req.body as object) };
              resolve(json(200, saved));
            },
            fail: () => resolve(problem(500, 'INTERNAL', '실패')),
          })
        ),
    });
    return { replies, saved: () => saved };
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const shown = (store: ReturnType<typeof makeStore>) => selectSettings(store.getState()).showWeekNumbers;
  /** 표시(저장됨) → 숨김 → 표시 */
  const hideThenShow = async (store: ReturnType<typeof makeStore>) => {
    const results = [false, true].map((showWeekNumbers) => store.dispatch(saveSettingsQuietly({ showWeekNumbers })).unwrap());
    await tick();
    return results;
  };

  it('둘 다 실패하면 저장된 적 없는 숨김이 아니라 마지막에 저장된 표시로 돌아간다', async () => {
    const { replies, saved } = manualServer();
    const store = makeStore();
    const results = await hideThenShow(store);
    expect(shown(store)).toBe(true); // 응답 전에도 마지막에 고른 값
    replies[0].fail();
    await tick();
    expect(shown(store)).toBe(true);
    replies[1].fail();
    const outcome = await Promise.all(results);
    expect(shown(store)).toBe(true);
    expect(shown(store)).toBe(saved().showWeekNumbers);
    expect(outcome).toEqual(['superseded', 'failed']);
  });

  it('앞 요청의 답을 받은 뒤에 다음 요청을 보내, 늦게 끝나도 마지막에 고른 값이 서버에 남는다', async () => {
    const { replies, saved } = manualServer();
    const store = makeStore();
    const results = await hideThenShow(store);
    expect(replies.map((reply) => reply.body)).toEqual([{ showWeekNumbers: false }]);
    replies[0].ok();
    await tick();
    expect(replies.map((reply) => reply.body)).toEqual([{ showWeekNumbers: false }, { showWeekNumbers: true }]);
    expect(shown(store)).toBe(true);
    replies[1].ok();
    expect(await Promise.all(results)).toEqual(['superseded', 'saved']);
    expect(shown(store)).toBe(true);
    expect(saved().showWeekNumbers).toBe(true);
  });

  it('앞은 저장되고 뒤만 실패하면 앞에서 저장된 숨김으로 돌아간다', async () => {
    const { replies, saved } = manualServer();
    const store = makeStore();
    const results = await hideThenShow(store);
    replies[0].ok();
    await tick();
    replies[1].fail();
    expect(await Promise.all(results)).toEqual(['superseded', 'failed']);
    expect(shown(store)).toBe(false);
    expect(saved().showWeekNumbers).toBe(false);
  });

  it('앞만 실패하고 뒤가 저장되면 표시가 남고, 되돌렸다는 알림도 뜨지 않는다', async () => {
    const { replies, saved } = manualServer();
    const store = makeStore();
    const saves = [false, true].map((showWeekNumbers) => store.dispatch(saveSettings({ showWeekNumbers })));
    await tick();
    replies[0].fail();
    await tick();
    replies[1].ok();
    await Promise.all(saves);
    expect(shown(store)).toBe(true);
    expect(saved().showWeekNumbers).toBe(true);
    expect(selectNotices(store.getState())).toHaveLength(0);
  });

  it('세 번 바꿔 모두 실패해도 처음 저장된 값으로 돌아가고, 다음 변경은 다시 저장된다', async () => {
    const { replies, saved } = manualServer();
    const store = makeStore();
    const results = [false, true, false].map((showWeekNumbers) => store.dispatch(saveSettingsQuietly({ showWeekNumbers })).unwrap());
    for (let i = 0; i < 3; i += 1) {
      await tick();
      replies[i].fail();
    }
    expect(await Promise.all(results)).toEqual(['superseded', 'superseded', 'failed']);
    expect(shown(store)).toBe(true);
    const next = store.dispatch(saveSettingsQuietly({ showWeekNumbers: false })).unwrap();
    await tick();
    replies[3].ok();
    expect(await next).toBe('saved');
    expect(shown(store)).toBe(false);
    expect(saved().showWeekNumbers).toBe(false);
  });

  it('다른 설정도 바꾼 순서대로 하나씩 보내며, 서로의 실패에 값이 바뀌지 않는다', async () => {
    const { replies } = manualServer();
    const store = makeStore();
    const week = store.dispatch(saveSettingsQuietly({ showWeekNumbers: false })).unwrap();
    const start = store.dispatch(saveSettingsQuietly({ weekStartDay: 'MON' })).unwrap();
    const slot = store.dispatch(saveSettingsQuietly({ slotMinutes: 30 })).unwrap();
    expect(selectSettings(store.getState())).toEqual({ ...DEFAULT_SETTINGS, showWeekNumbers: false, weekStartDay: 'MON', slotMinutes: 30 });
    await tick();
    expect(replies).toHaveLength(1);
    replies[0].ok();
    expect(await week).toBe('saved');
    await tick();
    replies[1].fail();
    expect(await start).toBe('failed');
    await tick();
    replies[2].ok();
    expect(await slot).toBe('saved');
    expect(replies.map((reply) => reply.body)).toEqual([{ showWeekNumbers: false }, { weekStartDay: 'MON' }, { slotMinutes: 30 }]);
    expect(selectSettings(store.getState())).toEqual({ ...DEFAULT_SETTINGS, showWeekNumbers: false, slotMinutes: 30 });
  });

  it('사이드바에서 바꾼 것과 테마도 달력 설정과 같은 줄에서 한 번에 하나만 보낸다 (D-149)', async () => {
    const { replies } = manualServer();
    const store = makeStore();
    const saves = [
      store.dispatch(saveSettings({ sidebarOpen: false })),
      store.dispatch(saveSettingsQuietly({ darkMode: true })),
      store.dispatch(saveSettings({ sidebarItems: [...DEFAULT_SETTINGS.sidebarItems].reverse() })),
    ];
    for (let i = 0; i < 3; i += 1) {
      await tick();
      expect(replies).toHaveLength(i + 1);
      replies[i].ok();
    }
    await Promise.all(saves);
    expect(replies.map((reply) => Object.keys(reply.body as object))).toEqual([['sidebarOpen'], ['darkMode'], ['sidebarItems']]);
  });

  it('연결이 끊겨 결과를 모르면 저장했다고 하지 않고, 기다리던 다음 변경은 이어서 보낸다', async () => {
    let call = 0;
    mockApi({
      'PATCH /settings': (req) => {
        call += 1;
        if (call === 1) throw new TypeError('Failed to fetch');
        return json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) });
      },
    });
    const store = makeStore();
    const results = [{ showWeekNumbers: false }, { slotMinutes: 30 as const }].map((patch) => store.dispatch(saveSettingsQuietly(patch)).unwrap());
    expect(await Promise.all(results)).toEqual(['failed', 'saved']);
    expect(selectSettings(store.getState())).toEqual({ ...DEFAULT_SETTINGS, slotMinutes: 30 });
  });
});
