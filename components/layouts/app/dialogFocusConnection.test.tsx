import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Schedule } from '@/types/api';
import { CATEGORIES, schedule } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';
import { fetchCategories } from '@store/slices/categorySlice';
import { makeStore } from '@store/store';

import AppShell from './AppShell';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 25, 10, 0)); // 2026-09-25(금)
});
afterEach(() => vi.useRealTimers());

const DENTIST = schedule({ id: 4, title: '치과', start: '2026-09-25T14:30:00', end: '2026-09-25T15:00:00' });
const LUNCH = schedule({ id: 5, title: '점심 약속', start: '2026-09-25T12:00:00', end: '2026-09-25T13:00:00' });

const setup = async (width: number, initial: Schedule[] = [LUNCH, DENTIST]) => {
  setViewportWidth(width);
  let schedules = initial;
  const api = mockApi({
    'GET /schedules': () => json(200, schedules),
    'GET /categories': () => json(200, CATEGORIES),
    'GET /todos': () => json(200, []),
    'GET /memos': () => json(200, []),
    'GET /ddays': () => json(200, []),
    'GET /dday-marks': () => json(200, []),
    'GET /diaries': () => json(200, []),
    'GET /diaries/2026-09-25': () => problem(404, 'NOT_FOUND', '없음'),
    'PATCH /schedules/:id': (req) => {
      schedules = schedules.map((s) => (req.path.endsWith(`/${s.id}`) ? { ...s, ...(req.body as object) } : s));
      return json(200, schedules.find((s) => req.path.endsWith(`/${s.id}`)));
    },
    'DELETE /schedules/:id': (req) => {
      schedules = schedules.filter((s) => !req.path.endsWith(`/${s.id}`));
      return json(204);
    },
  });
  const store = makeStore();
  await store.dispatch(fetchCategories());
  return { api, ...renderWithStore(<AppShell />, { store }) };
};
const pcHeader = () => within(screen.getByRole('banner', { name: '달력 도구' }));
const mobileHeader = () => within(screen.getByRole('banner', { name: '모바일 머리' }));
const month = () => within(screen.getByLabelText('월간 달력'));

describe('입력 창을 닫은 뒤 돌아갈 자리 (US-44, #509)', () => {
  it('PC 추가 메뉴 > 일정 → 닫으면 [추가]로', async () => {
    const { user } = await setup(1440);
    await user.click(pcHeader().getByRole('button', { name: '추가' }));
    await user.click(screen.getByRole('menuitem', { name: '일정' }));
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(pcHeader().getByRole('button', { name: '추가' })).toHaveFocus();
  });

  it('모바일 + > 일정 추가 → 닫으면 + 버튼으로', async () => {
    const { user } = await setup(390);
    const fab = screen.getAllByRole('button', { name: '추가' }).at(-1) as HTMLElement;
    await user.click(fab);
    await user.click(screen.getByRole('menuitem', { name: '일정 추가' }));
    await user.keyboard('{Escape}');
    expect(fab).toHaveFocus();
  });

  it('PC 필터 메뉴에서 연 카테고리 관리 → 닫으면 필터 버튼으로', async () => {
    const { user } = await setup(1440);
    await user.click(pcHeader().getByRole('button', { name: /카테고리 필터/ }));
    await user.click(screen.getByRole('button', { name: '카테고리 관리' }));
    await user.keyboard('{Escape}');
    expect(pcHeader().getByRole('button', { name: /카테고리 필터/ })).toHaveFocus();
  });

  it('모바일 필터 시트의 관리 → 닫으면 필터 버튼으로', async () => {
    const { user } = await setup(390);
    await user.click(mobileHeader().getByRole('button', { name: /카테고리 필터/ }));
    await user.click(screen.getByRole('button', { name: '관리' }));
    await user.click(within(screen.getByRole('dialog', { name: '카테고리 관리' })).getByRole('button', { name: '뒤로' }));
    expect(mobileHeader().getByRole('button', { name: /카테고리 필터/ })).toHaveFocus();
  });

  it('일정을 지우면 목록을 다시 받은 뒤 같은 칸의 남은 일정으로', async () => {
    const { user } = await setup(1440);
    await user.click(await month().findByRole('button', { name: /점심 약속/ }));
    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(screen.getByRole('button', { name: '삭제 확인' }));
    await waitFor(() => expect(month().queryByRole('button', { name: /점심 약속/ })).not.toBeInTheDocument());
    await waitFor(() => expect(month().getByRole('button', { name: /치과/ })).toHaveFocus());
  });

  it('하나뿐인 일정을 다른 날로 옮겨도 초점을 잃지 않고 달력 안에 남는다', async () => {
    const { user } = await setup(1440, [DENTIST]);
    await user.click(await month().findByRole('button', { name: /치과/ }));
    const dates = screen.getByRole('dialog', { name: '일정 수정' }).querySelectorAll<HTMLInputElement>('input[type="date"]');
    await user.clear(dates[1]);
    await user.type(dates[1], '2026-09-28');
    await user.clear(dates[0]);
    await user.type(dates[0], '2026-09-28');
    await user.click(screen.getAllByRole('button', { name: '저장' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 수정' })).not.toBeInTheDocument());
    await waitFor(() => {
      expect(document.body).not.toHaveFocus();
      expect(screen.getByRole('main')).toContainElement(document.activeElement as HTMLElement);
    });
  });

  it('사이드바에서 연 일기 창 → 닫으면 [일기 쓰기]로', async () => {
    const { user } = await setup(1440);
    await user.click(within(screen.getByRole('complementary', { name: '사이드바' })).getByRole('button', { name: '일기' }));
    const write = await screen.findByRole('button', { name: '9월 25일 (금) 일기 쓰기' });
    await user.click(write);
    await waitFor(() => expect(screen.getByRole('textbox', { name: '일기 내용' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(write).toHaveFocus();
  });
});
