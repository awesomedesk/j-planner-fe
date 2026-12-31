import { afterAll, describe, expect, it } from 'vitest';

import { applyThemeToDocument } from '@components/theme/themeCssVariables';
import type { ColorThemeCode } from '@utils/theme/theme_color';

import { contrast, themeColors } from './cssTheme';

const COMBOS = (['GREEN', 'BROWN', 'GRAY'] as ColorThemeCode[]).flatMap((code) => [false, true].map((isDark) => [code, isDark ? '다크' : '밝음', isDark] as const));

/** [글자·표시, 바탕, 최소 대비] — 테마 바탕 위 */
const ON_PAGE: [string, string, number][] = [
  ...['--tp-light', '--tp-panel'].flatMap((bg): [string, string, number][] => [
    ['--tp-dark', bg, 4.5],
    ['--tp-muted', bg, 4.5],
    ['--tp-theme1', bg, 4.5],
    ['--tp-sunday', bg, 4.5],
    ['--tp-saturday', bg, 4.5],
    ['--tp-danger-text', bg, 4.5],
    ['--tp-mark', bg, 3],
    ['--tp-focus', bg, 3],
  ]),
  ['--tp-muted', '--tp-today-bg', 4.5],
  ['--tp-draft-text', '--tp-light', 4.5],
  ['--tp-draft-line', '--tp-light', 3],
  ['--tp-on-theme2', '--tp-theme2', 4.5],
  ['--tp-light', '--tp-theme1', 4.5],
  ['--tp-theme1', '--tp-theme3', 4.5],
  ['--tp-focus', '--tp-theme3', 3],
];

/** 흰 영역 안 (바탕 흰색) */
const ON_WHITE: [string, string, number][] = [
  ...['--tp-muted', '--tp-theme1', '--tp-sunday', '--tp-saturday', '--tp-danger-text'].map((color): [string, string, number] => [color, '#FFFFFF', 4.5]),
  ['--tp-field-line', '#FFFFFF', 3],
  ['--tp-field-focus', '#FFFFFF', 3],
  ['--tp-light', '--tp-theme1', 4.5],
  ['--tp-theme1', '--tp-theme3', 4.5],
  ['#26301F', '--tp-theme3', 4.5],
];

afterAll(() => applyThemeToDocument('GREEN', false));

describe.each(COMBOS)('색 테마 대비 %s %s (#521, D-150, v1.11)', (code, _label, isDark) => {
  const { page, white } = themeColors(code, isDark);
  it.each(ON_PAGE)('테마 바탕: %s / %s ≥ %d', (color, bg, min) => expect(contrast(page(color), page(bg))).toBeGreaterThanOrEqual(min));
  it.each(ON_WHITE)('흰 영역: %s / %s ≥ %d', (color, bg, min) => expect(contrast(white(color), white(bg))).toBeGreaterThanOrEqual(min));

  it('흰 영역 안은 같은 테마의 밝은 모드 색 그대로', () => {
    const names = ['dark', 'theme1', 'theme2', 'theme3', 'light', 'muted', 'panel', 'line', 'mark', 'focus', 'sunday', 'saturday', 'danger-text', 'today-bg', 'draft-line', 'draft-text', 'field-line', 'on-theme2'];
    const inWhite = names.map((name) => white(`--tp-${name}`));
    const light = themeColors(code, false).page;
    expect(inWhite).toEqual(names.map((name) => light(`--tp-${name}`)));
  });
});

it('녹색 밝은 모드의 기존 값은 그대로 (#521)', () => {
  const { page } = themeColors('GREEN', false);
  expect(page('--tp-sunday')).toEqual(page('#A6323F'));
  expect(page('--tp-saturday')).toEqual(page('#2F62A8'));
  expect(page('--tp-danger-text')).toEqual(page('#B42318'));
  expect(page('--tp-draft-line')).toEqual(page('#3B4A35'));
  expect(page('--tp-on-theme2')).toEqual(page('#26301F'));
});
