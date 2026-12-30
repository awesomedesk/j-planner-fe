import { afterEach, describe, expect, it } from 'vitest';

import { currentFocusSpot, returnFocus, stopReturningFocus } from './returnFocus';

const $ = (selector: string) => document.querySelector(selector) as HTMLElement;
const tick = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => {
  stopReturningFocus();
  document.body.replaceChildren();
});

/* 화면 뼈대는 innerHTML 없이 만든다 (정적 금지 목록) */
const el = (tag: string, id: string, ...children: HTMLElement[]) => {
  const node = document.createElement(tag);
  node.id = id;
  node.append(...children);
  return node;
};

describe('창을 닫은 뒤 초점이 돌아갈 자리 (#509)', () => {
  it('연 버튼이 남아 있으면 그 버튼으로', () => {
    document.body.append(el('button', 'open'), el('button', 'other'));
    $('#open').focus();
    const spot = currentFocusSpot();
    $('#other').focus();
    returnFocus(spot);
    expect($('#open')).toHaveFocus();
  });

  it('닫은 뒤 목록을 다시 받으며 항목이 없어지면 그 자리의 다음 항목, 마지막이었으면 앞 항목으로', async () => {
    document.body.append(el('ul', 'list', el('li', 'a', el('button', 'a1')), el('li', 'b', el('button', 'b1')), el('li', 'c', el('button', 'c1'))));
    $('#b1').focus();
    returnFocus(currentFocusSpot());
    $('#b').remove();
    await tick();
    expect($('#c1')).toHaveFocus();
    // 옮겨 간 항목이 또 없어져도 이어서 찾는다
    $('#c').remove();
    await tick();
    expect($('#a1')).toHaveFocus();
  });

  it('메뉴를 닫으며 연 창이면 (누른 항목이 이미 없음) 그 메뉴를 연 버튼으로', () => {
    document.body.append(el('main', 'main'), el('div', 'box', el('button', 'trigger'), el('div', 'menu', el('button', 'item'))));
    $('#item').focus();
    $('#item').click();
    $('#menu').remove();
    returnFocus(currentFocusSpot());
    expect($('#trigger')).toHaveFocus();
  });

  it('가까운 자리가 없으면 본문(main)으로, 떠나면 tabindex를 남기지 않는다', () => {
    document.body.append(el('div', 'app', el('header', 'head', el('button', 'h1')), el('main', 'main'), el('div', 'pop', el('button', 'p1'))));
    $('#p1').focus();
    $('#p1').click();
    $('#pop').remove();
    returnFocus(currentFocusSpot());
    expect($('#main')).toHaveFocus();
    $('#h1').focus();
    expect($('#main')).not.toHaveAttribute('tabindex');
  });

  it('옮겨 갈 항목에서는 체크 칸보다 연 것과 같은 종류(제목 버튼)를 고른다 — 이어 누른 Space로 다른 Todo가 완료되지 않게', async () => {
    document.body.append(el('ul', 'list', el('li', 'a', el('input', 'a0'), el('button', 'a1')), el('li', 'b', el('input', 'b0'), el('button', 'b1'))));
    $('#b1').focus();
    returnFocus(currentFocusSpot());
    $('#b').remove();
    await tick();
    expect($('#a1')).toHaveFocus();
  });

  it('Safari처럼 눌러도 버튼에 초점이 가지 않는 브라우저에서도 누른 버튼으로 돌아간다', () => {
    document.body.append(el('div', 'app', el('button', 'open'), el('input', 'field')));
    $('#open').click();
    expect(document.body).toHaveFocus();
    const spot = currentFocusSpot();
    $('#field').focus();
    returnFocus(spot);
    expect($('#open')).toHaveFocus();
  });

  it('사용자가 다른 곳으로 옮긴 뒤에는 초점을 빼앗지 않는다', async () => {
    document.body.append(el('ul', 'list', el('li', 'a', el('button', 'a1')), el('li', 'b', el('button', 'b1'))), el('input', 'search'));
    $('#a1').focus();
    returnFocus(currentFocusSpot());
    $('#search').focus();
    $('#a').remove();
    await tick();
    expect($('#search')).toHaveFocus();
    $('#search').blur();
    $('#b').remove();
    await tick();
    expect(document.body).toHaveFocus();
  });
});
