import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Me, Settings, SettingsUpdateRequest } from '@/types/api';
import { json, mockApi, problem } from '@/test/mockApi';
import { createDemoBackend, installDemoMode } from '@utils/api/demo/demoBackend';
import { buildDemoData } from '@utils/api/demo/demoData';
import { makeStore } from '@store/store';

import { sessionRenewed } from './authSlice';
import { selectNotices } from './noticeSlice';
import { selectColorTheme, selectDarkMode } from './themeSlice';
import { applySettings, DEFAULT_SETTINGS, fetchSettings, saveSettings, saveSettingsQuietly, selectSettings, selectSidebarItems, selectSupportsSmallTodoCheckboxes } from './settingsSlice';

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
      showSmallTodoCheckboxes: true,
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
});

describe('설정 저장의 응답을 받지 못했을 때 (US-26, D-149, #463)', () => {
  const UNCONFIRMED = '저장 여부를 확인하지 못했어요. 새로고침해서 확인해 주세요.';
  const ME = { email: 'qa-a@example.com', name: '가', hasPassword: true, loginMethods: ['EMAIL'] } as Me;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  type Answer = (kind: 'ok' | 'reject' | 'lost' | 'lostButSaved' | 'gateway') => void;
  /** 답을 손으로 주는 서버. log = 받은 순서, saved = 서버에 남은 값 */
  const server = () => {
    const state = { saved: { ...DEFAULT_SETTINGS } as Settings, log: [] as string[], patches: [] as Answer[], reads: [] as ((ok: boolean) => void)[] };
    mockApi({
      'PATCH /settings': (req) => {
        state.log.push(`PATCH ${JSON.stringify(req.body)}`);
        return new Promise((resolve, reject) =>
          state.patches.push((kind) => {
            if (kind === 'ok' || kind === 'lostButSaved') state.saved = { ...state.saved, ...(req.body as object) };
            if (kind === 'ok') resolve(json(200, state.saved));
            else if (kind === 'reject') resolve(problem(400, 'VALIDATION_FAILED', '거절'));
            else if (kind === 'gateway') resolve({ status: 504, body: '<html>', contentType: 'text/html' });
            else reject(new TypeError('Failed to fetch'));
          })
        );
      },
      'GET /settings': () => {
        state.log.push('GET');
        const at = { ...state.saved }; // 조회를 받은 시점의 값
        return new Promise((resolve) => state.reads.push((ok) => resolve(ok ? json(200, at) : problem(500, 'INTERNAL', '실패'))));
      },
    });
    return state;
  };
  const value = (store: ReturnType<typeof makeStore>) => selectSettings(store.getState());
  const change = (store: ReturnType<typeof makeStore>, patch: SettingsUpdateRequest) => store.dispatch(saveSettingsQuietly(patch)).unwrap();
  const HIDE = 'PATCH {"showWeekNumbers":false}';

  it('성공이나 명확한 거절이면 다시 읽지 않는다', async () => {
    const api = server();
    const store = makeStore();
    const hide = change(store, { showWeekNumbers: false });
    api.patches[0]('ok');
    expect(await hide).toBe('saved');
    const show = change(store, { showWeekNumbers: true });
    api.patches[1]('reject');
    expect(await show).toBe('failed');
    await tick();
    expect(value(store).showWeekNumbers).toBe(false);
    expect(api.log).not.toContain('GET');
  });

  it.each([
    ['이미 저장됐으면 숨김', 'lostButSaved', false],
    ['저장되지 않았으면 표시', 'lost', true],
    ['중간 서버가 답을 대신한 504도 저장 여부를 모르는 것으로 본다', 'gateway', true],
  ] as const)('기다리던 월요일을 보낸 뒤 한 번만 읽고, 숨김은 다시 보내지 않는다: %s', async (_, kind, shown) => {
    const api = server();
    const store = makeStore();
    const hide = change(store, { showWeekNumbers: false });
    const monday = change(store, { weekStartDay: 'MON' });
    api.patches[0](kind);
    await tick();
    expect(api.log).toEqual([HIDE, 'PATCH {"weekStartDay":"MON"}']); // 줄이 비기 전에는 읽지 않는다
    expect(value(store).showWeekNumbers).toBe(false); // 모르는 동안 되돌리지 않는다
    api.patches[1]('ok');
    expect(await monday).toBe('saved');
    await tick();
    api.reads[0](true);
    expect(await hide).toBe('rechecked');
    await tick();
    expect(api.log).toEqual([HIDE, 'PATCH {"weekStartDay":"MON"}', 'GET']);
    expect(value(store)).toEqual({ ...DEFAULT_SETTINGS, weekStartDay: 'MON', showWeekNumbers: shown });
  });

  it('연속으로 응답을 못 받고 다시 읽기도 실패하면, 한 번만 읽고 저장됐다거나 되돌렸다고 하지 않는다', async () => {
    const api = server();
    const store = makeStore();
    const results = [change(store, { showWeekNumbers: false }), change(store, { weekStartDay: 'MON' })];
    api.patches[0]('lost');
    await tick();
    api.patches[1]('lost');
    await tick();
    api.reads[0](false);
    expect(await Promise.all(results)).toEqual(['unconfirmed', 'unconfirmed']);
    await tick();
    expect(api.log.filter((line) => line === 'GET')).toHaveLength(1);
    expect(api.patches).toHaveLength(2);
    expect(value(store)).toMatchObject({ showWeekNumbers: false, weekStartDay: 'MON' }); // 고른 값 그대로
  });

  it('확인하지 못한 항목을 다시 바꿔 거절되면 되돌렸다고 단정하지 않고, 저장되면 저장했다고 한다', async () => {
    const api = server();
    const store = makeStore();
    const lost = change(store, { showWeekNumbers: false });
    api.patches[0]('lost');
    await tick();
    api.reads[0](false);
    await lost;
    const rejected = change(store, { showWeekNumbers: false });
    api.patches[1]('reject');
    expect(await rejected).toBe('unconfirmed');
    expect(value(store).showWeekNumbers).toBe(true); // 마지막으로 확인된 값
    const ok = change(store, { showWeekNumbers: false });
    api.patches[2]('ok');
    expect(await ok).toBe('saved');
    expect(api.log.filter((line) => line === 'GET')).toHaveLength(1);
  });

  it('다시 읽는 동안 새로 바꾸면 그 응답은 버리고, 새 변경이 끝난 뒤 다시 한 번 읽는다', async () => {
    const api = server();
    const store = makeStore();
    const hide = change(store, { showWeekNumbers: false });
    api.patches[0]('lostButSaved');
    await tick();
    expect(api.reads).toHaveLength(1);
    const show = change(store, { showWeekNumbers: true });
    api.reads[0](true); // 숨김이 담긴 오래된 응답
    await tick();
    expect(value(store).showWeekNumbers).toBe(true);
    api.patches[1]('ok');
    await tick();
    api.reads[1](true);
    expect(await Promise.all([hide, show])).toEqual(['superseded', 'rechecked']);
    expect(value(store).showWeekNumbers).toBe(true);
    expect(api.log).toEqual([HIDE, 'GET', 'PATCH {"showWeekNumbers":true}', 'GET']);
  });

  it('다시 읽는 동안 계정이 바뀌면 이전 회원의 설정도 안내도 쓰지 않는다', async () => {
    const api = server();
    const store = makeStore();
    store.dispatch(sessionRenewed(ME));
    const hide = store.dispatch(saveSettings({ showWeekNumbers: false }));
    api.patches[0]('lost');
    await tick();
    store.dispatch(sessionRenewed({ ...ME, email: 'qa-b@example.com' }));
    store.dispatch(applySettings({ ...DEFAULT_SETTINGS, showWeekNumbers: false, colorTheme: 'BROWN' })); // 새 회원의 설정
    api.reads[0](true);
    await hide;
    expect(value(store)).toEqual({ ...DEFAULT_SETTINGS, showWeekNumbers: false, colorTheme: 'BROWN' });
    expect(selectNotices(store.getState())).toHaveLength(0);
  });

  it('계정이 바뀌면 기다리던 이전 회원의 변경을 새 계정으로 보내지 않고, 다시 읽지도 않는다', async () => {
    const api = server();
    const store = makeStore();
    store.dispatch(sessionRenewed(ME));
    const results = [change(store, { showWeekNumbers: false }), change(store, { weekStartDay: 'MON' })];
    store.dispatch(sessionRenewed({ ...ME, email: 'qa-b@example.com' }));
    api.patches[0]('lost');
    expect(await Promise.all(results)).toEqual(['superseded', 'superseded']);
    await tick();
    expect(api.log).toEqual([HIDE]);
  });

  it('그사이 둘러보기로 들어가면 기다리던 변경과 다시 읽은 값을 예시 화면에 쓰지 않는다', async () => {
    const api = server();
    const store = makeStore();
    let blocked = 0;
    const results = [change(store, { showWeekNumbers: false }), change(store, { weekStartDay: 'MON' })];
    installDemoMode(createDemoBackend(buildDemoData(new Date(2026, 10, 26)), () => (blocked += 1)));
    store.dispatch(applySettings(DEFAULT_SETTINGS));
    api.patches[0]('lost');
    expect(await Promise.all(results)).toEqual(['superseded', 'superseded']);
    expect(value(store)).toEqual(DEFAULT_SETTINGS);
    expect(blocked).toBe(0);
    expect(api.log).toEqual([HIDE]);
  });

  it('조회가 원래 저장보다 먼저 끝나면 조회 시점의 값만 보여 주고, 저장됐다고 하지 않는다', async () => {
    const api = server();
    const store = makeStore();
    const hide = change(store, { showWeekNumbers: false });
    api.patches[0]('lost');
    await tick();
    api.reads[0](true);
    expect(await hide).toBe('rechecked');
    expect(value(store).showWeekNumbers).toBe(true); // 조회 시점
    api.saved = { ...api.saved, showWeekNumbers: false }; // 서버에 늦게 반영
    await tick();
    expect(value(store).showWeekNumbers).toBe(true); // 스스로 또 읽지 않는다
    const reload = store.dispatch(fetchSettings()); // 새로고침
    await tick();
    api.reads[1](true);
    await reload;
    expect(value(store).showWeekNumbers).toBe(false);
  });

  it('사이드바에서 바꾼 것도 확인하지 못하면 알림으로 새로고침을 안내한다', async () => {
    const api = server();
    const store = makeStore();
    const save = store.dispatch(saveSettings({ sidebarOpen: false }));
    api.patches[0]('lost');
    await tick();
    api.reads[0](false);
    await save;
    expect(selectNotices(store.getState()).map((notice) => notice.message)).toEqual([UNCONFIRMED]);
  });
});

describe('저장하는 동안 설정을 새로 읽을 때 (US-26, D-149, #516)', () => {
  const ME = { email: 'qa-a@example.com', name: '가', hasPassword: true, loginMethods: ['EMAIL'] } as Me;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  /** 답을 손으로 주는 서버. read(값) = GET 응답 */
  const server = () => {
    const patches: { ok: () => void; reject: () => void; lose: () => void }[] = [];
    const reads: ((value: Partial<Settings>) => void)[] = [];
    mockApi({
      'PATCH /settings': (req) =>
        new Promise((resolve, reject) =>
          patches.push({
            ok: () => resolve(json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) })),
            reject: () => resolve(problem(400, 'VALIDATION_FAILED', '거절')),
            lose: () => reject(new TypeError('Failed to fetch')),
          })
        ),
      'GET /settings': () => new Promise((resolve) => reads.push((value) => resolve(json(200, { ...DEFAULT_SETTINGS, ...value })))),
    });
    return { patches, reads };
  };
  const value = (store: ReturnType<typeof makeStore>) => selectSettings(store.getState());
  const hide = (store: ReturnType<typeof makeStore>) => store.dispatch(saveSettingsQuietly({ showWeekNumbers: false })).unwrap();

  it('저장을 기다리는 항목은 덮지 않고 나머지는 새 값을 쓴다 (돌려주는 값도 같음)', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = hide(store);
    const reading = store.dispatch(fetchSettings()).unwrap();
    await tick();
    reads[0]({ showWeekNumbers: true, weekStartDay: 'MON', colorTheme: 'BROWN' });
    const expected = { ...DEFAULT_SETTINGS, showWeekNumbers: false, weekStartDay: 'MON', colorTheme: 'BROWN' };
    expect(await reading).toEqual(expected);
    expect(value(store)).toEqual(expected);
    expect(selectColorTheme(store.getState())).toBe('BROWN');
    patches[0].ok();
    expect(await saving).toBe('saved');
    expect(value(store)).toEqual(expected);
  });

  it('다크 모드·색 테마를 저장하는 중이면 화면 테마도 옛 값으로 돌아가지 않는다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = store.dispatch(saveSettings({ darkMode: true }));
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[0]({ darkMode: false });
    await reading;
    expect(selectDarkMode(store.getState())).toBe(true);
    patches[0].ok();
    await saving;
    expect(selectDarkMode(store.getState())).toBe(true);
  });

  it('새로 읽은 뒤 저장이 거절되면 마지막에 저장된 값으로 돌아간다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = hide(store);
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[0]({ weekStartDay: 'MON' });
    await reading;
    patches[0].reject();
    expect(await saving).toBe('failed');
    expect(value(store)).toEqual({ ...DEFAULT_SETTINGS, weekStartDay: 'MON' });
  });

  it('읽는 동안 저장이 먼저 끝나도, 저장 전에 읽은 옛 값으로 덮지 않는다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = hide(store);
    const reading = store.dispatch(fetchSettings());
    await tick();
    patches[0].ok();
    await saving;
    reads[0]({ showWeekNumbers: true });
    await reading;
    expect(value(store).showWeekNumbers).toBe(false);
  });

  it('읽기 시작한 뒤에 바꾼 항목도 덮지 않는다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const reading = store.dispatch(fetchSettings());
    await tick();
    const saving = hide(store);
    patches[0].ok();
    await saving;
    reads[0]({ showWeekNumbers: true, slotMinutes: 30 });
    await reading;
    expect(value(store)).toEqual({ ...DEFAULT_SETTINGS, showWeekNumbers: false, slotMinutes: 30 });
  });

  it('저장 여부를 모르는 항목도 덮지 않고, 저장이 끝난 뒤 새로 읽으면 새 값을 쓴다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = hide(store);
    patches[0].lose();
    await tick(); // reads[0] = 응답을 못 받은 뒤 한 번 다시 읽기
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[1]({ showWeekNumbers: true, slotMinutes: 30 });
    await reading;
    expect(value(store)).toMatchObject({ showWeekNumbers: false, slotMinutes: 30 });
    reads[0]({ showWeekNumbers: false });
    expect(await saving).toBe('rechecked');
    const later = store.dispatch(fetchSettings());
    await tick();
    reads[2]({ showWeekNumbers: true });
    await later;
    expect(value(store).showWeekNumbers).toBe(true);
  });

  it('계정이 바뀌면 새 회원의 설정을 그대로 쓰고, 이전 회원이 읽던 응답은 버린다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    store.dispatch(sessionRenewed(ME));
    const saving = hide(store);
    const old = store.dispatch(fetchSettings());
    await tick();
    store.dispatch(sessionRenewed({ ...ME, email: 'qa-b@example.com' }));
    const next = store.dispatch(fetchSettings());
    await tick();
    const NEXT = { ...DEFAULT_SETTINGS, showWeekNumbers: true, colorTheme: 'GRAY' as const };
    reads[1](NEXT);
    await next;
    expect(value(store)).toEqual(NEXT);
    reads[0]({ showWeekNumbers: false, colorTheme: 'BROWN' });
    await old;
    patches[0].reject();
    expect(await saving).toBe('superseded');
    expect(value(store)).toEqual(NEXT);
    expect(selectColorTheme(store.getState())).toBe('GRAY');
    expect(selectNotices(store.getState())).toHaveLength(0);
  });

  it('둘러보기에서는 회원이 저장하던 값이 아니라 예시 설정을 쓰고, 돌아와 읽으면 서버 값을 쓴다', async () => {
    const { patches, reads } = server();
    const store = makeStore();
    const saving = hide(store);
    installDemoMode(createDemoBackend(buildDemoData(new Date(2026, 10, 26)), () => undefined));
    await store.dispatch(fetchSettings());
    expect(value(store)).toEqual(DEFAULT_SETTINGS);
    patches[0].ok();
    expect(await saving).toBe('superseded');
    installDemoMode(null);
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[0]({ showWeekNumbers: false });
    await reading;
    expect(value(store).showWeekNumbers).toBe(false);
  });

  it('응답 본문이 멈춰도 10초 뒤 다음 변경을 보낸다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const bodies: string[] = [];
      vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
        if (init.method === 'PATCH') bodies.push(String(init.body));
        if (bodies.length !== 1 || init.method !== 'PATCH') return new Response(JSON.stringify(DEFAULT_SETTINGS), { status: 200 });
        const stream = new ReadableStream({ start: (body) => init.signal?.addEventListener('abort', () => body.error(new DOMException('aborted', 'AbortError'))) });
        return new Response(stream, { status: 200 });
      });
      const store = makeStore();
      const results = [hide(store), store.dispatch(saveSettingsQuietly({ weekStartDay: 'MON' })).unwrap()];
      await vi.advanceTimersByTimeAsync(9_000);
      expect(bodies).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(bodies).toEqual(['{"showWeekNumbers":false}', '{"weekStartDay":"MON"}']);
      expect(await Promise.all(results)).toEqual(['rechecked', 'saved']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('저장 여부를 끝내 모르는 항목을 나중에 새로 읽을 때 (US-26, D-149, #521)', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  /** 첫 PATCH(숨김)와 다시 읽기를 모두 놓쳐 저장 여부를 모르는 상태에서 시작한다 */
  const unconfirmed = async () => {
    const reads: ((ok: boolean, value?: Partial<Settings>) => void)[] = [];
    const patches: ((ok: boolean) => void)[] = [];
    mockApi({
      'PATCH /settings': (req) =>
        new Promise((resolve) => patches.push((ok) => resolve(ok ? json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) }) : json(504)))),
      'GET /settings': () =>
        new Promise((resolve) => reads.push((ok, value) => resolve(ok ? json(200, { ...DEFAULT_SETTINGS, ...value }) : problem(500, 'INTERNAL', '실패')))),
    });
    const store = makeStore();
    const hide = store.dispatch(saveSettingsQuietly({ showWeekNumbers: false })).unwrap();
    patches[0](false);
    await tick();
    reads[0](false);
    expect(await hide).toBe('unconfirmed');
    expect(selectSettings(store.getState()).showWeekNumbers).toBe(false);
    return { store, reads, patches };
  };

  it('남은 저장이 없을 때 시작한 읽기가 성공하면 읽은 값으로 맞추고, 그 뒤 거절되면 그 값으로 돌아간다', async () => {
    const { store, reads, patches } = await unconfirmed();
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[1](true, { showWeekNumbers: true });
    await reading;
    expect(selectSettings(store.getState()).showWeekNumbers).toBe(true);
    const again = store.dispatch(saveSettingsQuietly({ showWeekNumbers: false })).unwrap();
    patches[1](true);
    expect(await again).toBe('saved'); // 이제 저장 여부를 아는 항목
  });

  it('그 읽기가 실패하면 고른 값을 그대로 둔다', async () => {
    const { store, reads } = await unconfirmed();
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[1](false);
    await reading;
    expect(selectSettings(store.getState()).showWeekNumbers).toBe(false);
  });

  it('다른 저장이 남아 있을 때 시작한 읽기는 모르는 항목을 덮지 않는다', async () => {
    const { store, reads, patches } = await unconfirmed();
    const monday = store.dispatch(saveSettingsQuietly({ weekStartDay: 'MON' })).unwrap();
    const reading = store.dispatch(fetchSettings());
    await tick();
    reads[1](true, { showWeekNumbers: true });
    await reading;
    patches[1](true);
    await monday;
    expect(selectSettings(store.getState())).toMatchObject({ showWeekNumbers: false, weekStartDay: 'MON' });
  });

  it('읽는 동안 새로 바꾸면 그 응답으로 덮지 않는다', async () => {
    const { store, reads, patches } = await unconfirmed();
    const reading = store.dispatch(fetchSettings());
    await tick();
    const monday = store.dispatch(saveSettingsQuietly({ weekStartDay: 'MON' })).unwrap();
    reads[1](true, { showWeekNumbers: true });
    await reading;
    patches[1](true);
    await monday;
    expect(selectSettings(store.getState())).toMatchObject({ showWeekNumbers: false, weekStartDay: 'MON' });
  });
});

describe('작은 Todo 체크칸 설정을 확인할 수 없을 때 (US-15·26, D-154·155, #537)', () => {
  const { showSmallTodoCheckboxes: _omit, ...LEGACY } = DEFAULT_SETTINGS;
  const HIDE: SettingsUpdateRequest = { showSmallTodoCheckboxes: false };
  const SHOW: SettingsUpdateRequest = { showSmallTodoCheckboxes: true };
  const lost = () => {
    throw new TypeError('Failed to fetch');
  };
  type Handler = Parameters<typeof mockApi>[0][string];
  /** 첫 GET은 first, 그다음부터 again */
  const open = async (first: object, patch: Handler = () => json(200, LEGACY), again: Handler = () => json(200, first)) => {
    let reads = 0;
    const api = mockApi({ 'GET /settings': (req) => (reads++ === 0 ? json(200, first) : again(req)), 'PATCH /settings': patch });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    const shown = () => ({ value: selectSettings(store.getState()).showSmallTodoCheckboxes, supported: selectSupportsSmallTodoCheckboxes(store.getState()) });
    const save = (patchBody: SettingsUpdateRequest) => store.dispatch(saveSettingsQuietly(patchBody)).unwrap();
    return { api, store, shown, save };
  };
  const echo: Handler = (req) => json(200, { ...DEFAULT_SETTINGS, ...(req.body as object) });

  it('처음 읽기 전과 읽기 실패 뒤에는 지원하는지 모르므로 선택란 없이 표시', async () => {
    mockApi({ 'GET /settings': () => problem(500, 'INTERNAL', '실패') });
    const store = makeStore();
    expect(selectSupportsSmallTodoCheckboxes(store.getState())).toBe(false);
    await store.dispatch(fetchSettings());
    expect(selectSupportsSmallTodoCheckboxes(store.getState())).toBe(false);
    expect(selectSettings(store.getState()).showSmallTodoCheckboxes).toBe(true);
  });

  it.each([
    ['숨김(false)', { ...DEFAULT_SETTINGS, ...HIDE }, { value: false, supported: true }],
    ['표시(true)', DEFAULT_SETTINGS, { value: true, supported: true }],
    ['누락', LEGACY, { value: true, supported: false }],
    ['null', { ...DEFAULT_SETTINGS, showSmallTodoCheckboxes: null }, { value: true, supported: false }],
    ['문자열', { ...DEFAULT_SETTINGS, showSmallTodoCheckboxes: 'false' }, { value: true, supported: false }],
  ])('읽은 값이 %s', async (_, body, expected) => {
    const { shown } = await open(body);
    expect(shown()).toEqual(expected);
  });

  it.each([
    ['항목이 없으면', () => json(200, LEGACY)],
    ['보낸 값과 다르면', () => json(200, DEFAULT_SETTINGS)],
    ['본문이 비었으면', () => json(200, null)],
  ] as [string, Handler][])('저장 응답에 %s 실패로 보고 되돌리며, 선택란은 다음에 읽을 때까지 남는다', async (_, patch) => {
    const { api, store, shown, save } = await open(DEFAULT_SETTINGS, patch, () => json(200, LEGACY));
    expect(await save(HIDE)).toBe('failed');
    expect(shown()).toEqual({ value: true, supported: true });
    expect(api.calls('GET /settings')).toHaveLength(1);
    await store.dispatch(fetchSettings());
    expect(shown()).toEqual({ value: true, supported: false });
  });

  it('앞에서 저장된 숨김이 있으면 그 값으로 되돌린다', async () => {
    let count = 0;
    const { shown, save } = await open(DEFAULT_SETTINGS, (req) => (count++ === 0 ? echo(req) : json(200, LEGACY)));
    expect(await save(HIDE)).toBe('saved');
    expect(await save(SHOW)).toBe('failed');
    expect(shown().value).toBe(false);
  });

  it('뒤이어 다시 골랐으면 앞 응답이 뒤의 선택을 덮지 않는다', async () => {
    let count = 0;
    const { shown, save } = await open({ ...DEFAULT_SETTINGS, ...HIDE }, (req) => (count++ === 0 ? json(200, LEGACY) : echo(req)));
    const results = [save(SHOW), save(HIDE)];
    expect(await Promise.all(results)).toEqual(['superseded', 'saved']);
    expect(shown()).toEqual({ value: false, supported: true });
  });

  it('함께 보낸 다른 항목은 저장된 대로 둔다', async () => {
    const { store, shown, save } = await open(DEFAULT_SETTINGS, () => json(200, { ...LEGACY, slotMinutes: 30 }));
    expect(await save({ ...HIDE, slotMinutes: 30 })).toBe('failed');
    expect(shown().value).toBe(true);
    expect(selectSettings(store.getState()).slotMinutes).toBe(30);
  });

  it('다른 항목만 바꾼 응답에 이 항목이 없어도 그 저장은 성공이다', async () => {
    const { shown, save } = await open(DEFAULT_SETTINGS);
    expect(await save({ slotMinutes: 30 })).toBe('saved');
    expect(shown()).toEqual({ value: true, supported: true });
  });

  it.each([
    ['다시 읽기 실패', () => problem(500, 'INTERNAL', '실패')],
    ['다시 읽은 값에 항목 누락', () => json(200, LEGACY)],
  ] as [string, Handler][])('저장 응답이 없고 %s: 선택란 없이 표시로 동작하고, 저장 여부를 모른다고 한다', async (_, again) => {
    const { api, shown, save } = await open(DEFAULT_SETTINGS, lost, again);
    expect(await save(HIDE)).toBe('unconfirmed');
    expect(shown()).toEqual({ value: true, supported: false });
    expect(api.calls('PATCH /settings')).toHaveLength(1);
    expect(api.calls('GET /settings')).toHaveLength(2);
  });

  it('저장 응답이 없어도 다시 읽은 값에 항목이 있으면 그 값으로 맞춘다', async () => {
    const { shown, save } = await open(DEFAULT_SETTINGS, lost, () => json(200, { ...DEFAULT_SETTINGS, ...HIDE }));
    expect(await save(HIDE)).toBe('rechecked');
    expect(shown()).toEqual({ value: false, supported: true });
  });

  it('확인하지 못한 뒤 새로 읽어 항목이 있으면 선택란과 값이 돌아온다', async () => {
    let fail = true;
    const { store, shown, save } = await open(DEFAULT_SETTINGS, lost, () => (fail ? problem(500, 'INTERNAL', '실패') : json(200, { ...DEFAULT_SETTINGS, ...HIDE })));
    await save(HIDE);
    fail = false;
    await store.dispatch(fetchSettings());
    expect(shown()).toEqual({ value: false, supported: true });
  });

  it('다시 읽는 동안 계정이 바뀌면 이전 회원의 결과로 선택란을 바꾸지 않는다', async () => {
    const me = (email: string) => ({ email, name: '가', hasPassword: true, loginMethods: ['EMAIL'] }) as Me;
    let answer: (value: ReturnType<typeof json>) => void = () => undefined;
    const { store, shown, save } = await open(DEFAULT_SETTINGS, lost, () => new Promise((resolve) => (answer = resolve)));
    store.dispatch(sessionRenewed(me('qa-a@example.com')));
    const result = save(HIDE);
    await new Promise((resolve) => setTimeout(resolve, 10));
    store.dispatch(sessionRenewed(me('qa-b@example.com')));
    answer(json(200, LEGACY));
    expect(await result).toBe('superseded');
    expect(shown().supported).toBe(true);
  });
});
