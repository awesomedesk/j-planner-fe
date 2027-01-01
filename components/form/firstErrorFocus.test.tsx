import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { mockApi, problem, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { setTime, timeValue } from '@/test/time';
import { setViewportWidth } from '@/test/viewport';
import QuickAddSchedule from '@components/schedule/quick/QuickAddSchedule';
import ScheduleFormDialog from '@components/schedule/form/ScheduleFormDialog';
import TodoFormDialog from '@components/todo/form/TodoFormDialog';

/** 저장을 눌렀는데 입력이 잘못됐을 때: 첫 오류 칸으로 이동 + 오류 설명 연결 (US-10·15·44, #543) */
const scrolled = vi.fn();
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 24, 14, 17));
  setViewportWidth(1440);
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function scrollIntoView() {
    scrolled(this);
  };
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

const invalid = (...errors: [string, string][]) =>
  problem(400, 'VALIDATION_FAILED', '입력값을 확인하세요', errors.map(([field, message]) => ({ field, message })));
const common = { categories: CATEGORIES, onClose: vi.fn(), onSaved: vi.fn() };
const openSchedule = (post?: () => MockResponse) => {
  const api = mockApi(post ? { 'POST /schedules': post } : {});
  return { api, ...renderWithStore(<ScheduleFormDialog target={{ mode: 'create', baseDate: '2026-09-24' }} {...common} />) };
};
const openTodo = (post?: () => MockResponse) => {
  const api = mockApi(post ? { 'POST /todos': post } : {});
  return { api, ...renderWithStore(<TodoFormDialog target={{ mode: 'create', baseDate: '2026-09-24' }} {...common} />) };
};
const openQuick = (post?: () => MockResponse) => {
  const api = mockApi(post ? { 'POST /schedules': post } : {});
  const view = renderWithStore(
    <QuickAddSchedule variant="popover" date="2026-09-24" startTime="14:00" {...common} onOpenDetail={vi.fn()} onTodoSaved={vi.fn()} onOpenTodoDetail={vi.fn()} onPreviewChange={vi.fn()} />
  );
  return { api, ...view };
};
type User = ReturnType<typeof openSchedule>['user'];
const save = (user: User) => user.click(screen.getAllByRole('button', { name: '저장' })[0]);
const title = () => screen.getByRole('textbox', { name: '제목' });
const select = (name: string) => screen.getByRole('combobox', { name });

describe('일정 창 (#543)', () => {
  it('오류가 여럿이면 맨 위 칸에 초점을 두고 보이게 스크롤한다. 고친 칸의 오류만 사라지고, 다시 저장하면 다음 오류 칸으로', async () => {
    const { user, api } = openSchedule();
    const url = screen.getByRole('textbox', { name: 'URL' });
    await user.type(url, '주소');
    await save(user);
    expect(title()).toHaveFocus();
    expect(scrolled).toHaveBeenLastCalledWith(title());
    expect(title()).toHaveAccessibleDescription('제목을 입력하세요');
    expect(url).toHaveAccessibleDescription(/^http/);

    await user.keyboard('회의');
    expect(title()).toHaveAccessibleDescription('');
    expect(title()).not.toBeInvalid();
    expect(url).toBeInvalid();
    expect(url).toHaveValue('주소');
    await save(user);
    expect(url).toHaveFocus();
    expect(api.calls('POST /schedules')).toHaveLength(0);
  });

  it('종료가 시작보다 빠르면 종료 시간 칸으로. 종료 날짜로 고쳐도 오류가 사라진다', async () => {
    const { user } = openSchedule();
    await user.type(title(), '야근');
    setTime(screen, '종료 시간', '01:00');
    await save(user);
    expect(select('종료 시간 시')).toHaveFocus();
    expect(select('종료 시간 시')).toHaveAccessibleDescription(/종료가 시작보다 빨라요/);
    expect(select('종료 시간 분')).toHaveAccessibleDescription(/종료가 시작보다 빨라요/);
    fireEvent.change(screen.getByLabelText('종료 날짜'), { target: { value: '2026-09-25' } });
    expect(screen.queryByText(/종료가 시작보다 빨라요/)).not.toBeInTheDocument();
    expect(select('종료 시간 시')).not.toBeInvalid();
  });

  it('시작 날짜를 지우고 저장하면 그 칸으로. 다시 골라도 종료 날짜·시간은 그대로', async () => {
    const { user } = openSchedule();
    await user.type(title(), '회의');
    const start = screen.getByLabelText('시작 날짜');
    fireEvent.change(start, { target: { value: '' } });
    await save(user);
    expect(start).toHaveFocus();
    expect(start).toHaveAccessibleDescription('시작 날짜를 고르세요');
    setTime(screen, '시작 시간', '15:30');
    expect(start).toBeInvalid();
    fireEvent.change(start, { target: { value: '2026-09-24' } });
    expect(start).not.toBeInvalid();
    expect(screen.getByLabelText('종료 날짜')).toHaveValue('2026-09-24');
    expect(timeValue(screen, '종료 시간')).toBe('16:00');
  });

  it('종일이면 서버가 알린 시작 오류도 보이는 날짜 칸으로', async () => {
    const { user } = openSchedule(() => invalid(['start', '시작을 확인하세요']));
    await user.type(title(), '연차');
    await user.click(screen.getByRole('switch', { name: '종일' }));
    await save(user);
    const start = screen.getByLabelText('시작 날짜');
    await waitFor(() => expect(start).toHaveFocus());
    expect(start).toHaveAccessibleDescription('시작을 확인하세요');
    fireEvent.change(start, { target: { value: '2026-09-25' } });
    expect(start).not.toBeInvalid();
  });

  it('서버가 알린 카테고리·장소 오류: 카테고리 칸으로, 고치면 그 오류만 사라진다', async () => {
    const { user } = openSchedule(() => invalid(['location.name', '장소가 길어요'], ['categoryId', '없는 카테고리예요']));
    await user.type(title(), '회의');
    await save(user);
    await waitFor(() => expect(select('카테고리')).toHaveFocus());
    expect(select('카테고리')).toHaveAccessibleDescription('없는 카테고리예요');
    await user.selectOptions(select('카테고리'), '업무');
    expect(select('카테고리')).not.toBeInvalid();
    expect(screen.getByRole('textbox', { name: '장소' })).toHaveAccessibleDescription('장소가 길어요');
    expect(title()).toHaveValue('회의');
  });
});

describe('Todo 창 (#543)', () => {
  it('제목 → 마감일 순서로 옮기고 설명을 잇는다', async () => {
    const { user } = openTodo();
    await user.click(screen.getByRole('radio', { name: '기간' }));
    const end = screen.getByLabelText('마감일');
    fireEvent.change(end, { target: { value: '2026-09-20' } });
    await save(user);
    expect(title()).toHaveFocus();
    expect(title()).toHaveAccessibleDescription('제목을 입력하세요');
    await user.keyboard('보고서');
    await save(user);
    expect(end).toHaveFocus();
    expect(end).toHaveAccessibleDescription('마감일이 시작일보다 빨라요');
  });

  it('종료 시간 오류: 그 칸으로. 시작 시간으로 고쳐도 사라진다', async () => {
    const { user } = openTodo();
    await user.type(title(), '운동');
    await user.click(screen.getByRole('switch', { name: '시간 지정' }));
    setTime(screen, '종료 시간', '10:00');
    await save(user);
    expect(select('종료 시간 시')).toHaveFocus();
    expect(select('종료 시간 시')).toHaveAccessibleDescription('종료가 시작보다 늦어야 해요');
    setTime(screen, '시작 시간', '09:00');
    expect(select('종료 시간 시')).not.toBeInvalid();
    expect(screen.queryByText('종료가 시작보다 늦어야 해요')).not.toBeInTheDocument();
  });

  it.each([
    ['하루', '날짜'],
    ['기간', '시작일'],
    ['주간 목표', '날짜'],
    ['월간 목표', '달'],
  ])('%s: 서버가 알린 날짜·카테고리 오류 → %s 칸으로', async (type, label) => {
    const { user } = openTodo(() => invalid(['categoryId', '없는 카테고리예요'], ['startDate', '날짜를 확인하세요']));
    await user.click(screen.getByRole('radio', { name: type }));
    await user.type(title(), '운동');
    await save(user);
    await waitFor(() => expect(screen.getByLabelText(label)).toHaveFocus());
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription('날짜를 확인하세요');
    expect(select('카테고리')).toHaveAccessibleDescription('없는 카테고리예요');
  });
});

describe('빠른 추가 (#543)', () => {
  it('제목 없이 저장하면 제목 칸으로, 오류가 칸 설명으로 읽히고 고치면 사라진다', async () => {
    const { user } = openQuick();
    await user.selectOptions(select('카테고리'), '업무');
    await save(user);
    expect(title()).toHaveFocus();
    expect(title()).toHaveAccessibleDescription('제목을 입력하세요');
    expect(select('카테고리')).toHaveDisplayValue('업무');
    await user.keyboard('회의');
    expect(title()).not.toBeInvalid();
  });

  it('서버가 알린 시간·카테고리 오류도 칸에 잇고 위 칸부터', async () => {
    const { user } = openQuick(() => invalid(['categoryId', '없는 카테고리예요'], ['end', '종료를 확인하세요']));
    await user.type(title(), '회의');
    await save(user);
    await waitFor(() => expect(select('종료 시간 시')).toHaveFocus());
    expect(select('종료 시간 시')).toHaveAccessibleDescription('종료를 확인하세요');
    expect(select('카테고리')).toHaveAccessibleDescription('없는 카테고리예요');
    setTime(screen, '종료 시간', '16:00');
    expect(screen.queryByText('종료를 확인하세요')).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('없는 카테고리예요')).toBeInTheDocument();
  });

  it('시간 범위 오류는 종료 날짜·시간 칸 설명으로 이어진다', () => {
    openQuick();
    setTime(screen, '종료 시간', '14:00');
    expect(select('종료 시간 시')).toHaveAccessibleDescription(/종료가 시작과 같아요/);
    expect(screen.getByRole('button', { name: /^종료 날짜/ })).toHaveAccessibleDescription(/종료가 시작과 같아요/);
  });
});
