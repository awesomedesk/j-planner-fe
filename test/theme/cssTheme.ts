import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { applyThemeToDocument } from '@components/theme/themeCssVariables';
import type { ColorThemeCode } from '@utils/theme/theme_color';

/**
 * jsdom은 색 변수(var·color-mix)를 계산하지 않아서, app/globals.css의 선언을 읽어 6가지 테마의 실제 색을 계산한다 (#521, D-150)
 */
type Rgb = [number, number, number];
type Vars = Map<string, string>;

const css = readFileSync(join(__dirname, '..', '..', 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selectors: selector.split(';').at(-1)!.split(',').map((one) => one.trim()),
  declarations: [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const),
}));
const declare = (vars: Vars, selectors: string[]) =>
  rules.filter((rule) => rule.selectors.some((one) => selectors.includes(one))).forEach((rule) => rule.declarations.forEach(([name, value]) => vars.set(name, value)));

const splitTopLevel = (text: string) => {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
};

function toRgb(value: string, vars: Vars): Rgb {
  if (value.startsWith('#')) return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb;
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (name) return toRgb(vars.get(name) ?? `없는 변수 ${name}`, vars);
  const mix = /^color-mix\((.*)\)$/.exec(value)?.[1];
  if (!mix) throw new Error(`계산할 수 없는 색: ${value}`);
  const [, first, second] = splitTopLevel(mix);
  const [, color, percent] = /^(.*?)\s+(\d+)%$/.exec(first)!;
  const [a, b] = [toRgb(color, vars), toRgb(second, vars)];
  return a.map((channel, i) => (channel * Number(percent)) / 100 + b[i] * (1 - Number(percent) / 100)) as Rgb;
}

/** 테마를 문서에 적용한 뒤의 색. `page` = 테마 바탕, `white` = 흰 영역(`white-area`) 안 */
export function themeColors(code: ColorThemeCode, isDark: boolean) {
  applyThemeToDocument(code, isDark);
  const root = document.documentElement;
  const page: Vars = new Map();
  declare(page, [':root', `:root[data-color='${root.dataset.color}']`, `:root[data-theme='${root.dataset.theme}']`]);
  [...root.style].filter((name) => name.startsWith('--')).forEach((name) => page.set(name, root.style.getPropertyValue(name)));
  const white: Vars = new Map(page);
  declare(white, ['.white-area']);
  const reader = (vars: Vars) => (color: string) => toRgb(color.startsWith('--') ? `var(${color})` : color, vars);
  return { page: reader(page), white: reader(white) };
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((channel) => channel / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 대비 */
export const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
