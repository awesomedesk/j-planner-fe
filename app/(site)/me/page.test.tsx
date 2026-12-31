import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { json, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { signedIn } from '@components/account/testHelpers';
import ThemeProvider from '@components/theme/ThemeProvider';
import { applyThemeToDocument } from '@components/theme/themeCssVariables';
import { DEFAULT_SETTINGS, fetchSettings } from '@store/slices/settingsSlice';
import { makeStore } from '@store/store';

import MyAccount from './page';

const root = document.documentElement;
const saved = () => json(200, { ...DEFAULT_SETTINGS, colorTheme: 'BROWN', darkMode: true, startView: 'WEEK' });
const open = (store = makeStore()) => renderWithStore(<ThemeProvider><MyAccount /></ThemeProvider>, { store });

afterEach(() => applyThemeToDocument('GREEN', false));

describe('내 계정을 주소로 바로 열어도 저장한 색 테마 (#521)', () => {
  it('저장한 테마와 다크 모드로 보인다', async () => {
    signedIn({ 'GET /settings': saved });
    const { findByRole } = open();
    expect(await findByRole('heading', { level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(root.dataset).toMatchObject({ color: 'BROWN', theme: 'dark' }));
  });

  it('처음 화면도 함께 정해 두어 달력으로 갈 때 월간이 잠깐 보이지 않는다 (#443)', async () => {
    signedIn({ 'GET /settings': saved });
    const { store } = open();
    await waitFor(() => expect(store.getState().calendar.viewMode).toBe('WEEK'));
  });

  it('설정을 못 받으면 기본 테마로 화면은 그대로 쓴다', async () => {
    signedIn({ 'GET /settings': () => problem(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.') });
    const { store, findByRole } = open();
    expect(await findByRole('heading', { level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(store.getState().settings.status).toBe('failed'));
    expect(root.dataset.theme).toBe('light');
  });

  it('달력에서 이미 받았으면 다시 받지 않는다', async () => {
    const api = signedIn({ 'GET /settings': saved });
    const store = makeStore();
    await store.dispatch(fetchSettings());
    const { findByRole } = open(store);
    await findByRole('heading', { level: 1 });
    expect(api.calls('GET /settings')).toHaveLength(1);
  });

  it('로그인하지 않았으면 설정을 묻지 않는다', async () => {
    const api = signedIn({ 'GET /me': () => problem(401, 'UNAUTHENTICATED', '로그인이 필요해요') });
    const { store } = open();
    await waitFor(() => expect(store.getState().auth.status).toBe('signedOut'));
    expect(api.calls('GET /settings')).toHaveLength(0);
  });
});
