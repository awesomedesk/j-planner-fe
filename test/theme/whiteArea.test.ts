import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const lines = ['app', 'components']
  .flatMap((dir) => walk(join(root, dir)))
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .flatMap((path) => readFileSync(path, 'utf8').split('\n').map((text, i) => ({ at: `${relative(root, path)}:${i + 1}`, text })));
const where = (found: (text: string) => boolean) => lines.filter(({ text }) => found(text)).map(({ at }) => at);

describe('색 테마가 바뀌어도 읽히는 색만 쓴다 (#521, D-150, v1.11)', () => {
  it('흰 바탕(bg-white)에는 늘 white-area를 함께 붙인다', () => {
    expect(lines.some(({ text }) => text.includes('white-area bg-white'))).toBe(true);
    expect(where((text) => /(?<![\w:-])bg-white(?![\w-])/.test(text.replaceAll('white-area bg-white', '')))).toEqual([]);
  });

  it.each([
    ['오류 글자는 text-tp-danger', /(?<![\w-])text-danger(?![\w-])/],
    ['초점선에 Theme2를 쓰지 않는다', /ring-tp-theme2/],
    ['고른 날 테두리에 Theme2를 쓰지 않는다', /0 0 0 2px var\(--tp-theme2\)/],
    ['스위치 꺼짐 색 #BDB79B', /switch-off|BDB79B/i],
    ['임시 블록의 고정 색', /3B4A35/i],
  ])('쓰지 않는 색: %s', (_name, pattern) => expect(where((text) => pattern.test(text))).toEqual([]));

  it('블록·막대 글자와 이전·다음 달 날짜는 투명도로 흐리게 하지 않는다', () => {
    const files = ['common/ScheduleBar.tsx', 'common/TimetableBlock.tsx', 'monthly/CalendarMonthly.tsx'].map((name) => `components/calendar/${name}:`);
    expect(where((text) => /(?<![\w-])opacity-\d/.test(text)).filter((at) => files.some((file) => at.startsWith(file)))).toEqual([]);
  });
});
