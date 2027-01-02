import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CATEGORIES } from '@/test/fixtures';
import { json, mockApi, problem } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { pressTwice, submitAgain } from '@/test/submitTwice';

import CategoryManagerDialog from './CategoryManagerDialog';

const WITH_STUDY = [...CATEGORIES, { ...CATEGORIES[1], id: 9, name: 'Study', sortOrder: 4 }];

const setup = (routes: Parameters<typeof mockApi>[0] = {}) => {
  const api = mockApi({ 'GET /categories': () => json(200, WITH_STUDY), ...routes });
  const onClose = vi.fn();
  const view = renderWithStore(<CategoryManagerDialog onClose={onClose} />);
  return { api, onClose, ...view };
};

const newGroup = () => screen.getByRole('group', { name: '새 카테고리' });
const newColors = () => within(newGroup()).getByRole('group', { name: '색상' });

const rowOf = async (name: string) => {
  const list = await screen.findByRole('list', { name: '카테고리 목록' });
  const row = await within(list).findByText(name, { selector: 'span' });
  return row.closest('li') as HTMLElement;
};

describe('카테고리 관리 (US-04)', () => {
  it('창을 열 때마다 목록을 새로 받는다 (연결 개수 최신화)', async () => {
    const { api } = setup();
    await rowOf('공부');
    expect(api.calls('GET /categories')).toHaveLength(1);
  });

  it('미지정은 맨 위, 회색, "기본 · 맨 위 고정" 표시, 수정·삭제·이동 버튼 없음 (D-014, D-037)', async () => {
    setup();
    const rows = within(await screen.findByRole('list', { name: '카테고리 목록' })).getAllByRole('listitem');
    await waitFor(() => expect(rows[0]).toHaveTextContent('미지정'));
    const first = within(screen.getAllByRole('listitem')[0]);
    expect(first.getByText('기본 · 맨 위 고정')).toBeInTheDocument();
    expect(first.queryByRole('button')).not.toBeInTheDocument();
  });

  it('연결된 일정·Todo 수를 보여준다 (D-032)', async () => {
    const row = await (setup(), rowOf('업무'));
    expect(row).toHaveTextContent('일정 3 · Todo 3');
  });

  it('색을 고르지 않고 추가하면 color: null로 보낸다 (D-037)', async () => {
    const { api, user } = setup({ 'POST /categories': (req) => json(201, { id: 20, ...(req.body as object) }) });
    await rowOf('공부');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    await waitFor(() => expect(api.calls('POST /categories')).toHaveLength(1));
    expect(api.calls('POST /categories')[0].body).toEqual({ name: '독서', color: null });
    await waitFor(() => expect(api.calls('GET /categories')).toHaveLength(2)); // 추가 뒤 다시 받기
  });

  it('고른 색을 다시 누르면 선택 해제 → 선택 없음(null) (D-039)', async () => {
    const { api, user } = setup({ 'POST /categories': (req) => json(201, { id: 20, ...(req.body as object) }) });
    await rowOf('공부');
    const red = within(within(newGroup()).getByRole('group', { name: '색상' })).getByRole('button', { name: '빨강' });
    await user.click(red);
    expect(red).toHaveAttribute('aria-pressed', 'true');
    await user.click(red);
    expect(red).toHaveAttribute('aria-pressed', 'false');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    await waitFor(() => expect(api.calls('POST /categories')[0]?.body).toEqual({ name: '독서', color: null }));
  });

  it('같은 이름(대소문자·악센트·앞뒤 공백 무시)은 요청 없이 안내 (D-035)', async () => {
    const { api, user } = setup();
    await rowOf('Study');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), ' STUDY ');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    expect(screen.getByText('이미 있는 이름이에요 (같은 이름 추가·변경 불가)')).toBeInTheDocument();
    expect(api.calls('POST /categories')).toHaveLength(0);
  });

  it('서버가 409 CATEGORY_NAME_DUPLICATED를 주면 같은 안내', async () => {
    const { user } = setup({ 'POST /categories': () => problem(409, 'CATEGORY_NAME_DUPLICATED', '같은 이름의 카테고리가 이미 있습니다: 독서') });
    await rowOf('공부');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    expect(await screen.findByText('이미 있는 이름이에요 (같은 이름 추가·변경 불가)')).toBeInTheDocument();
  });

  it('줄에서 바로 이름·색 수정 → 바뀐 것만 PATCH (D-037)', async () => {
    const { api, user } = setup({ 'PATCH /categories/:id': (req) => json(200, { ...CATEGORIES[2], ...(req.body as object) }) });
    await user.click(within(await rowOf('업무')).getByRole('button', { name: '수정' }));
    const input = within(screen.getByRole('group', { name: '업무 수정' })).getByRole('textbox', { name: '이름' });
    await user.clear(input);
    await user.type(input, '회사');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(api.calls('PATCH /categories/:id')).toHaveLength(1));
    expect(api.calls('PATCH /categories/:id')[0]).toMatchObject({ path: '/categories/3', body: { name: '회사' } });
  });

  it('삭제는 줄에서 "지울까요?" + 확인/취소로 한 번 더 확인 (D-037)', async () => {
    const { api, user } = setup({ 'DELETE /categories/:id': () => json(204) });
    await user.click(within(await rowOf('업무')).getAllByRole('button', { name: '삭제' })[0]);
    expect(screen.getByText(/을\(를\) 지울까요\? 일정 3 · Todo 3은 미지정으로 옮겨져요/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(api.calls('DELETE /categories/:id')).toHaveLength(0);

    await user.click(within(await rowOf('업무')).getAllByRole('button', { name: '삭제' })[0]);
    await user.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(api.calls('DELETE /categories/:id')[0]?.path).toBe('/categories/3'));
  });

  it('지울지 물을 때 초점은 [취소]로, 취소하면 그 줄의 [수정]으로, 지우면 목록으로 (#504)', async () => {
    const { user } = setup({ 'DELETE /categories/:id': () => json(204) });
    await user.click(within(await rowOf('업무')).getByRole('button', { name: '삭제' }));
    expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(within(await rowOf('업무')).getByRole('button', { name: '수정' })).toHaveFocus();
    await user.click(within(await rowOf('업무')).getByRole('button', { name: '삭제' }));
    await user.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(screen.getByRole('list', { name: '카테고리 목록' })).toHaveFocus());
  });

  it("안내문은 '~요' 말투 (#504)", async () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: '카테고리 관리' });
    expect(within(dialog).getByText(/함께 쓰는 꼬리표예요\. .*테마색\)이에요\.$/)).toBeInTheDocument();
    expect(await within(dialog).findByText(/순서를 바꿔요\. .*목록에도 이 순서로 보여요\.$/)).toBeInTheDocument();
    expect(within(dialog).getByText('삭제하면 연결된 일정·Todo는 미지정으로 옮겨져요.')).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/니다/);
  });

  it('▲ 두 번째 카테고리를 올리면 afterId: null(미지정 바로 뒤) (D-029)', async () => {
    const { api, user } = setup({ 'PUT /categories/:id/position': () => json(200, CATEGORIES[2]) });
    await user.click(await screen.findByRole('button', { name: '업무 위로' }));
    await waitFor(() => expect(api.calls('PUT /categories/:id/position')[0]).toMatchObject({ path: '/categories/3/position', body: { afterId: null } }));
    expect(screen.getByRole('button', { name: '공부 위로' })).toBeDisabled();
  });

  it('입력 중에 닫으면 "작성을 취소할까요?" (D-037)', async () => {
    const { onClose, user } = setup();
    await rowOf('공부');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독');
    await user.click(screen.getAllByRole('button', { name: '닫기' })[0]);
    expect(screen.getByRole('alertdialog', { name: '작성을 취소할까요?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

});

describe("'새 카테고리' 입력 그룹 (#368 D-111 · 승인 ef2c8b7 규칙 v1.5)", () => {
  it('한 그룹 안에서 이름 → 색상(6색) → 색 상태 → 미리보기 → [카테고리 추가] 순서, 이름 옆 추가 버튼은 없다', async () => {
    setup();
    await rowOf('공부');
    const group = newGroup();
    const controls = Array.from(group.querySelectorAll('input, button')).map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim() ?? (el as HTMLInputElement).name);
    expect(controls).toEqual(['', '파랑', '빨강', '초록', '황토', '보라', '회색', '카테고리 추가']);
    expect(within(group).getByRole('textbox', { name: '이름' })).toBeInTheDocument();
    expect(within(group).getAllByRole('button')).toHaveLength(7); // 6색 + 추가 (이름 옆 추가 없음)
    for (const swatch of within(newColors()).getAllByRole('button')) expect(swatch).toHaveAttribute('type', 'button');
  });

  it("색을 안 고르면 '선택 안 함 · 기본색(파랑)으로 저장돼요', 미리보기는 파랑 점 + 이름(비면 '새 카테고리')", async () => {
    const { user } = setup();
    await rowOf('공부');
    expect(within(newGroup()).getByText('선택 안 함 · 기본색(파랑)으로 저장돼요')).toBeInTheDocument();
    const preview = within(newGroup()).getByRole('img', { name: /미리보기/ });
    expect(preview).toHaveAccessibleName('미리보기: 파랑 새 카테고리');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    expect(within(newGroup()).getByRole('img', { name: /미리보기/ })).toHaveAccessibleName('미리보기: 파랑 독서');
  });

  it("색을 고르면 ✓·눌림 표시와 '선택: 보라 · 다시 누르면 선택 해제', 다시 누르면 기본색 안내로 (D-039)", async () => {
    const { user } = setup();
    await rowOf('공부');
    const purple = within(newColors()).getByRole('button', { name: '보라' });
    await user.click(purple);
    expect(purple).toHaveAttribute('aria-pressed', 'true');
    expect(purple).toHaveTextContent('✓');
    expect(within(newGroup()).getByText('선택: 보라 · 다시 누르면 선택 해제')).toBeInTheDocument();
    expect(within(newGroup()).getByRole('img', { name: /미리보기/ })).toHaveAccessibleName('미리보기: 보라 새 카테고리');
    await user.click(purple);
    expect(purple).toHaveAttribute('aria-pressed', 'false');
    expect(within(newGroup()).getByText('선택 안 함 · 기본색(파랑)으로 저장돼요')).toBeInTheDocument();
  });

  it('추가에 성공하면 이름·색을 비우고 이름 칸에 초점', async () => {
    const { api, user } = setup({ 'POST /categories': (req) => json(201, { id: 20, ...(req.body as object) }) });
    await rowOf('공부');
    await user.click(within(newColors()).getByRole('button', { name: '초록' }));
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    await waitFor(() => expect(api.calls('POST /categories')).toHaveLength(1));
    expect(api.calls('POST /categories')[0].body).toEqual({ name: '독서', color: '#2F7A4B' });
    await waitFor(() => expect(within(newGroup()).getByRole('textbox', { name: '이름' })).toHaveValue(''));
    expect(within(newGroup()).getByRole('textbox', { name: '이름' })).toHaveFocus();
    expect(within(newColors()).getByRole('button', { name: '초록' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('추가를 두 번 빠르게 눌러도 1개만 보낸다 (전송 잠금)', async () => {
    const { api, user } = setup({ 'POST /categories': (req) => new Promise((resolve) => setTimeout(() => resolve(json(201, { id: 20, ...(req.body as object) })), 30)) });
    await rowOf('공부');
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.dblClick(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    await waitFor(() => expect(api.calls('POST /categories').length).toBeGreaterThan(0));
    expect(api.calls('POST /categories')).toHaveLength(1);
  });

  it('실패하면 입력·색을 그대로 두고, 오류는 이름 칸에 이어 붙는다', async () => {
    const { user } = setup({ 'POST /categories': () => problem(409, 'CATEGORY_NAME_DUPLICATED', '중복') });
    await rowOf('공부');
    await user.click(within(newColors()).getByRole('button', { name: '보라' }));
    await user.type(within(newGroup()).getByRole('textbox', { name: '이름' }), '독서');
    await user.click(within(newGroup()).getByRole('button', { name: '카테고리 추가' }));
    const input = within(newGroup()).getByRole('textbox', { name: '이름' });
    await waitFor(() => expect(input).toHaveAccessibleDescription('이미 있는 이름이에요 (같은 이름 추가·변경 불가)'));
    expect(input).toHaveValue('독서');
    expect(within(newColors()).getByRole('button', { name: '보라' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('수정 행: "업무 수정" 그룹에 이름 → 색상 → 미리보기 → [취소][저장]이 마지막, 저장하면 그 줄 [수정]에 초점', async () => {
    const { user } = setup({ 'PATCH /categories/:id': (req) => json(200, { ...CATEGORIES[2], ...(req.body as object) }) });
    await user.click(within(await rowOf('업무')).getByRole('button', { name: '수정' }));
    const group = screen.getByRole('group', { name: '업무 수정' });
    const order = Array.from(group.querySelectorAll('input, button')).map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim());
    expect(order.slice(-2)).toEqual(['취소', '저장']);
    expect(order.indexOf('파랑')).toBeLessThan(order.indexOf('취소'));
    expect(within(group).getByRole('img', { name: /미리보기/ })).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: '보라' }));
    await user.click(within(group).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: '업무 수정' })).not.toBeInTheDocument());
    expect(within(await rowOf('업무')).getByRole('button', { name: '수정' })).toHaveFocus();
  });
});

describe('카테고리 수정 저장은 한 번만 (US-04, D-169, #556)', () => {
  type Reply = ReturnType<typeof json>;
  const KEY = 'PATCH /categories/:id';
  const editGroup = () => screen.getByRole('group', { name: '업무 수정' });
  const saveButton = () => within(editGroup()).getByRole('button', { name: '저장' });
  const nameInput = () => within(editGroup()).getByRole('textbox', { name: '이름' });
  const purple = () => within(editGroup()).getByRole('button', { name: '보라' });
  const slow = (reply: () => Reply) => () => new Promise<Reply>((resolve) => setTimeout(() => resolve(reply()), 50));
  const saved = () => json(200, { ...CATEGORIES[2], name: '회사' });
  const serverError = () => problem(500, 'INTERNAL_ERROR', '서버 오류');

  /** '업무'의 이름과 색을 바꾼 상태까지 */
  const openChanged = async (patch: () => Promise<Reply>) => {
    const view = setup({ [KEY]: patch });
    await view.user.click(within(await rowOf('업무')).getByRole('button', { name: '수정' }));
    await view.user.clear(nameInput());
    await view.user.type(nameInput(), '회사');
    await view.user.click(purple());
    return view;
  };
  const expectClosed = () => waitFor(() => expect(screen.queryByRole('group', { name: '업무 수정' })).not.toBeInTheDocument());

  it('화면이 다시 그려지기 전에 저장을 두 번 눌러도 요청은 한 번, 저장 뒤 그 줄의 [수정]에 초점', async () => {
    const { api } = await openChanged(slow(saved));
    pressTwice(saveButton());
    await expectClosed();
    expect(api.calls(KEY)).toHaveLength(1);
    expect(api.calls(KEY)[0].body).toMatchObject({ name: '회사', color: expect.any(String) });
    await waitFor(async () => expect(within(await rowOf('업무')).getByRole('button', { name: '수정' })).toHaveFocus());
  });

  it('저장하는 도중에 다시 제출해도 요청은 한 번', async () => {
    const { api, user } = await openChanged(slow(saved));
    await user.click(saveButton());
    expect(saveButton()).toBeDisabled();
    submitAgain(saveButton());
    await expectClosed();
    expect(api.calls(KEY)).toHaveLength(1);
  });

  it('실패하면 이름과 색이 그대로 남고, 다시 저장하면 한 번 더 보낸다', async () => {
    let count = 0;
    const { api, user } = await openChanged(slow(() => (++count === 1 ? serverError() : saved())));
    pressTwice(saveButton());
    await waitFor(() => expect(api.calls(KEY).length).toBeGreaterThan(0));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(api.calls(KEY)).toHaveLength(1);
    expect(nameInput()).toHaveValue('회사');
    expect(purple()).toHaveAttribute('aria-pressed', 'true');

    await user.click(saveButton());
    await expectClosed();
    expect(api.calls(KEY)).toHaveLength(2);
    expect(api.calls(KEY)[1].body).toEqual(api.calls(KEY)[0].body);
  });

  it('바꾼 것이 없으면 두 번 눌러도 요청 없이 닫힌다', async () => {
    const { api, user } = setup({ [KEY]: saved });
    await user.click(within(await rowOf('업무')).getByRole('button', { name: '수정' }));
    pressTwice(saveButton());
    await expectClosed();
    expect(api.calls(KEY)).toHaveLength(0);
  });

  it('저장 중에 취소하고 다른 카테고리를 고쳐도 그 저장은 막히지 않는다', async () => {
    const { api, user } = await openChanged(() => new Promise<Reply>(() => {}));
    await user.click(saveButton());
    await user.click(within(editGroup()).getByRole('button', { name: '취소' }));
    await user.click(within(await rowOf('공부')).getByRole('button', { name: '수정' }));
    const other = screen.getByRole('group', { name: '공부 수정' });
    await user.type(within(other).getByRole('textbox', { name: '이름' }), '방');
    await user.click(within(other).getByRole('button', { name: '저장' }));
    expect(api.calls(KEY)).toHaveLength(2);
  });
});

describe('먼저 보낸 수정의 늦은 응답은 지금 하는 편집을 건드리지 않는다 (US-04, D-169, #561)', () => {
  type Reply = ReturnType<typeof json>;
  const KEY = 'PATCH /categories/:id';
  const WORK = CATEGORIES.find((c) => c.name === '업무')!;
  const STUDY = CATEGORIES.find((c) => c.name === '공부')!;
  const group = (name: string) => screen.getByRole('group', { name: `${name} 수정` });
  const nameIn = (name: string) => within(group(name)).getByRole('textbox', { name: '이름' });
  const press = (name: string, button: string) => within(group(name)).getByRole('button', { name: button });
  const editButton = async (name: string) => within(await rowOf(name)).getByRole('button', { name: '수정' });
  const duplicated = () => problem(409, 'CATEGORY_NAME_DUPLICATED', '이미 있는 이름이에요');
  const invalid = () =>
    json(400, { status: 400, code: 'VALIDATION_FAILED', detail: '입력값을 확인하세요', errors: [{ field: 'name', message: '이름을 확인해 주세요' }] });
  const serverError = () => problem(500, 'INTERNAL_ERROR', '서버 오류');

  /** '업무'를 '회사'로 저장(응답 대기) → 취소. answer(id, 응답)로 늦게 답한다 */
  const leaveWhileSaving = async () => {
    const waiting = new Map<number, (reply: Reply) => void>();
    let items = WITH_STUDY;
    const view = setup({
      'GET /categories': () => json(200, items),
      [KEY]: (req) => new Promise<Reply>((resolve) => waiting.set(Number(req.path.split('/').at(-1)), resolve)),
    });
    await view.user.click(await editButton('업무'));
    await view.user.clear(nameIn('업무'));
    await view.user.type(nameIn('업무'), '회사');
    await view.user.click(press('업무', '저장'));
    await view.user.click(press('업무', '취소'));
    const answer = async (id: number, reply: Reply) => {
      waiting.get(id)!(reply);
      await new Promise((resolve) => setTimeout(resolve, 60));
    };
    const succeed = (id: number, name: string) => {
      items = items.map((c) => (c.id === id ? { ...c, name } : c));
      return answer(id, json(200, items.find((c) => c.id === id)));
    };
    return { ...view, answer, succeed };
  };
  /** '공부'를 열어 이름과 색을 바꾸고 이름 칸에 머문다 */
  const editStudy = async (user: Awaited<ReturnType<typeof leaveWhileSaving>>['user']) => {
    await user.click(await editButton('공부'));
    await user.click(press('공부', '보라'));
    await user.type(nameIn('공부'), '방');
  };
  const expectStudyKept = () => {
    expect(nameIn('공부')).toHaveValue('공부방');
    expect(press('공부', '보라')).toHaveAttribute('aria-pressed', 'true');
    expect(nameIn('공부')).toHaveFocus();
    expect(nameIn('공부')).toHaveAttribute('aria-invalid', 'false');
  };

  it('첫 저장이 성공해도 다른 카테고리의 이름·색·초점이 그대로이고, 목록은 새 이름으로 바뀐다', async () => {
    const { user, succeed } = await leaveWhileSaving();
    await editStudy(user);
    await succeed(WORK.id, '회사');
    expectStudyKept();
    expect(await rowOf('회사')).toBeVisible();
    expect(nameIn('공부')).toHaveFocus();
  });

  it.each([
    ['이름 중복', duplicated],
    ['입력값 오류', invalid],
    ['서버 오류', serverError],
  ])('첫 저장이 실패해도(%s) 다른 카테고리의 칸에 오류를 옮기지 않는다', async (_, reply) => {
    const { user, answer } = await leaveWhileSaving();
    await editStudy(user);
    await answer(WORK.id, reply());
    expectStudyKept();
  });

  it('새 카테고리 이름을 쓰고 있으면 초점을 가져가지 않는다', async () => {
    const { user, succeed } = await leaveWhileSaving();
    const input = within(newGroup()).getByRole('textbox', { name: '이름' });
    await user.type(input, '여행');
    await succeed(WORK.id, '회사');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('여행');
  });

  it('두 저장이 겹쳐도 잠금은 각자 응답이 올 때까지다 — 첫 응답이 둘째의 [저장]을 풀지 않고, 둘째가 첫째의 [수정]을 풀지 않는다', async () => {
    const { api, user, succeed } = await leaveWhileSaving();
    await editStudy(user);
    await user.click(press('공부', '저장'));
    expect(await editButton('업무')).toBeDisabled();
    await succeed(WORK.id, '회사');
    expect(press('공부', '저장')).toBeDisabled();
    expect(await editButton('회사')).toBeEnabled();
    submitAgain(press('공부', '저장'));
    expect(api.calls(KEY)).toHaveLength(2);
    await succeed(STUDY.id, '공부방');
    expect(await editButton('공부방')).toHaveFocus();
  });

  it('첫 저장이 실패해도 둘째 저장이 끝난 뒤 초점은 둘째 줄의 [수정]으로', async () => {
    const { user, answer, succeed } = await leaveWhileSaving();
    await editStudy(user);
    await user.click(press('공부', '저장'));
    await answer(WORK.id, serverError());
    await succeed(STUDY.id, '공부방');
    expect(await editButton('공부방')).toHaveFocus();
  });

  it.each([
    ['성공', null],
    ['이름 중복', duplicated],
  ])('창을 닫았다 열어 같은 카테고리를 다시 고치는 중이면 첫 저장의 응답(%s)이 와도 그대로다', async (_, reply) => {
    const { user, answer, succeed, rerender } = await leaveWhileSaving();
    rerender(<CategoryManagerDialog key="again" onClose={vi.fn()} />);
    await user.click(await editButton('업무'));
    await user.clear(nameIn('업무'));
    await user.type(nameIn('업무'), '일터');
    await (reply ? answer(WORK.id, reply()) : succeed(WORK.id, '회사'));
    const input = nameIn(reply ? '업무' : '회사');
    expect(input).toHaveValue('일터');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });
});

describe('저장하는 동안 같은 편집에 더 쓴 것을 지킨다 (US-04, D-178, #561)', () => {
  type Reply = ReturnType<typeof json>;
  const KEY = 'PATCH /categories/:id';
  const WORK = CATEGORIES.find((c) => c.name === '업무')!;
  const group = () => screen.getByRole('group', { name: / 수정$/ });
  const nameInput = () => within(group()).getByRole('textbox', { name: '이름' });
  const press = (name: string) => within(group()).getByRole('button', { name });
  const duplicated = () => problem(409, 'CATEGORY_NAME_DUPLICATED', '이미 있는 이름이에요');
  const invalid = (field: string) =>
    json(400, { status: 400, code: 'VALIDATION_FAILED', detail: '입력값을 확인하세요', errors: [{ field, message: '값을 확인해 주세요' }] });
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

  /** '업무'를 '회사'로 바꿔 저장을 보내고 응답을 기다리는 상태. 목록 응답도 listReplies로 붙잡을 수 있다 */
  const saving = async () => {
    const waiting: ((reply: Reply) => void)[] = [];
    const lists: ((reply: Reply) => void)[] = [];
    const state = { name: WORK.name, color: WORK.color, holdsList: false };
    const list = () => json(200, WITH_STUDY.map((c) => (c.id === WORK.id ? { ...c, name: state.name, color: state.color } : c)));
    const view = setup({
      'GET /categories': () => (state.holdsList ? new Promise<Reply>((resolve) => lists.push(resolve)) : list()),
      [KEY]: () => new Promise<Reply>((resolve) => waiting.push(resolve)),
    });
    await view.user.click(within(await rowOf('업무')).getByRole('button', { name: '수정' }));
    const rename = async (name: string) => {
      await view.user.clear(nameInput());
      await view.user.type(nameInput(), name);
    };
    await rename('회사');
    await view.user.click(press('저장'));
    const patches = () => view.api.calls(KEY).map((call) => call.body);
    /** 마지막으로 보낸 저장에 답한다 */
    const answer = async (reply: Reply) => {
      waiting.at(-1)!(reply);
      await settle();
    };
    const succeed = () => {
      Object.assign(state, patches().at(-1));
      return answer(json(200, { ...WORK, name: state.name, color: state.color }));
    };
    return { ...view, rename, patches, answer, succeed, lists, state, list };
  };
  const expectClosed = () => expect(screen.queryByRole('group', { name: / 수정$/ })).not.toBeInTheDocument();

  it('이름을 더 쓰면 성공해도 편집·이름·초점이 남고, 저절로 보내지 않는다. 다시 저장하면 그 이름을 보내고 닫힌다', async () => {
    const { user, rename, patches, succeed } = await saving();
    await rename('회사 일');
    await succeed();
    expect(nameInput()).toHaveValue('회사 일');
    expect(nameInput()).toHaveFocus();
    expect(patches()).toEqual([{ name: '회사' }]);

    await user.click(press('저장'));
    expect(patches()).toEqual([{ name: '회사' }, { name: '회사 일' }]);
    await succeed();
    expectClosed();
    expect(within(await rowOf('회사 일')).getByRole('button', { name: '수정' })).toHaveFocus();
  });

  it('색만 바꿔도 남고, 다시 저장하면 색만 보낸다', async () => {
    const { user, patches, succeed } = await saving();
    await user.click(press('보라'));
    await succeed();
    expect(press('보라')).toHaveAttribute('aria-pressed', 'true');
    expect(press('보라')).toHaveFocus();
    await user.click(press('저장'));
    expect(patches()[1]).toEqual({ color: expect.any(String) });
  });

  it('앞뒤 공백만 더한 것은 바뀐 것이 아니라서 전처럼 닫힌다', async () => {
    const { user, succeed } = await saving();
    await user.type(nameInput(), ' ');
    await succeed();
    expectClosed();
  });

  it('원래 이름으로 되돌리면 이미 저장된 이름과 다르므로 그대로 남고, 목록을 받기 전에 저장해도 원래 이름을 보낸다', async () => {
    const { user, rename, patches, succeed, state } = await saving();
    await rename('업무');
    state.holdsList = true;
    await succeed();
    expect(nameInput()).toHaveValue('업무');
    await user.click(press('저장'));
    expect(patches()).toEqual([{ name: '회사' }, { name: '업무' }]);
  });

  it('더 쓴 것을 저장한 값으로 되돌려 저장하면 요청 없이 닫힌다', async () => {
    const { user, rename, patches, succeed, state } = await saving();
    await rename('회사 일');
    state.holdsList = true;
    await succeed();
    await rename('회사');
    await user.click(press('저장'));
    expectClosed();
    expect(patches()).toHaveLength(1);
  });

  it('두 번 이어 저장했을 때 먼저 부른 목록이 늦게 와도 나중 이름이 남는다', async () => {
    const { user, rename, succeed, lists, state, list } = await saving();
    await rename('회사 일');
    state.holdsList = true;
    await succeed();
    const oldList = list();
    await user.click(press('저장'));
    await succeed();
    lists[1](list());
    await settle();
    lists[0](oldList);
    await settle();
    expect(await rowOf('회사 일')).toBeVisible();
  });

  it('닫을 때는 저장한 값과 견줘 더 쓴 것이 있으면 묻는다 (D-037)', async () => {
    const { user, rename, succeed, state, onClose } = await saving();
    await rename('업무');
    state.holdsList = true;
    await succeed();
    await user.click(screen.getAllByRole('button', { name: '닫기' })[0]);
    expect(await screen.findByText('작성을 취소할까요?')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['이름 중복', duplicated],
    ['이름 오류', () => invalid('name')],
  ])('보낸 이름의 오류(%s)는 새로 쓴 이름의 오류로 보이지 않고, 새 이름은 다시 저장할 수 있다', async (_, reply) => {
    const { user, rename, patches, answer } = await saving();
    await rename('회사 일');
    await answer(reply());
    expect(nameInput()).toHaveValue('회사 일');
    expect(nameInput()).toHaveAttribute('aria-invalid', 'false');
    expect(nameInput()).toHaveFocus();
    await user.click(press('저장'));
    expect(patches()).toEqual([{ name: '회사' }, { name: '회사 일' }]);
  });

  it('색만 바꿨으면 보낸 이름의 오류는 그대로 보이고, 색으로 옮긴 초점은 남는다', async () => {
    const { user, answer } = await saving();
    await user.click(press('보라'));
    await answer(duplicated());
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(press('보라')).toHaveFocus();
  });

  it.each([
    ['이름 중복', duplicated],
    ['서버 오류', () => problem(500, 'INTERNAL_ERROR', '서버 오류')],
  ])('실패했을 때(%s) 잠긴 [저장]에서 초점을 잃었으면 이름 칸으로 돌아온다', async (_, reply) => {
    const { answer } = await saving();
    // 브라우저는 누른 버튼이 잠기면 초점을 뺀다 (jsdom은 그대로 둔다)
    act(() => (document.activeElement as HTMLElement).blur());
    await answer(reply());
    expect(nameInput()).toHaveFocus();
  });

  it('실패했을 때 새 카테고리 이름을 쓰고 있으면 초점을 옮기지 않는다', async () => {
    const { user, answer } = await saving();
    const input = within(newGroup()).getByRole('textbox', { name: '이름' });
    await user.type(input, '여행');
    await answer(duplicated());
    expect(input).toHaveFocus();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
  });
});
