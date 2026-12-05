import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithStore } from '@/test/render';
import { applySettings } from '@store/slices/settingsSlice';
import { makeStore } from '@store/store';

import TimeSelect from './TimeSelect';

const draw = (value: string, timeFormat: '24H' | '12H' = '24H') => {
  const store = makeStore();
  store.dispatch(applySettings({ timeFormat }));
  const onChange = vi.fn();
  renderWithStore(<TimeSelect label="시작 시간" value={value} onChange={onChange} />, { store });
  const group = screen.getByRole('group', { name: '시작 시간' });
  return { onChange, group, select: (name: string) => within(group).getByRole('combobox', { name: `시작 시간 ${name}` }) };
};
const optionTexts = (select: HTMLElement) => Array.from((select as HTMLSelectElement).options).map((o) => o.textContent);

describe('시간 선택 — 브라우저 선택 상자 (D-040·127, US-26)', () => {
  it('24시간: [시 00~23] [분 00~59], 지금 값이 골라져 있고 열어도 값이 바뀌지 않는다', () => {
    const { onChange, group, select } = draw('14:07');
    expect(group).toHaveAttribute('data-time-value', '14:07');
    expect(within(group).queryByRole('combobox', { name: '시작 시간 오전/오후' })).not.toBeInTheDocument();
    expect(optionTexts(select('시'))).toHaveLength(24);
    expect(optionTexts(select('시'))[0]).toBe('00');
    expect(optionTexts(select('분'))).toHaveLength(60); // 분 단위로 고를 수 있다
    expect(select('시')).toHaveDisplayValue('14');
    expect(select('분')).toHaveDisplayValue('07');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('24시간: 시·분을 바꾸면 HH:mm으로 알린다 (23:59 경계도)', () => {
    const { onChange, select } = draw('14:07');
    fireEvent.change(select('시'), { target: { value: '23' } });
    expect(onChange).toHaveBeenLastCalledWith('23:07');
    fireEvent.change(select('분'), { target: { value: '59' } });
    expect(onChange).toHaveBeenLastCalledWith('14:59');
  });

  it('12시간: [오전/오후] [시 1~12] [분 00~59] — 00:30은 오전 12시 30분', () => {
    const { select } = draw('00:30', '12H');
    expect(optionTexts(select('오전/오후'))).toEqual(['오전', '오후']);
    expect(optionTexts(select('시'))).toEqual(['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
    expect(select('오전/오후')).toHaveDisplayValue('오전');
    expect(select('시')).toHaveDisplayValue('12');
    expect(select('분')).toHaveDisplayValue('30');
  });

  it('12시간: 오전→오후, 시를 바꿔도 HH:mm(24시간)으로 알린다', () => {
    const { onChange, select } = draw('23:59', '12H');
    expect(select('오전/오후')).toHaveDisplayValue('오후');
    expect(select('시')).toHaveDisplayValue('11');
    fireEvent.change(select('오전/오후'), { target: { value: 'AM' } });
    expect(onChange).toHaveBeenLastCalledWith('11:59');
    fireEvent.change(select('시'), { target: { value: '12' } });
    expect(onChange).toHaveBeenLastCalledWith('12:59'); // 오후 12시 = 정오
  });

  it('오류면 선택 상자에 aria-invalid', () => {
    const store = makeStore();
    renderWithStore(<TimeSelect label="종료 시간" value="10:00" invalid onChange={vi.fn()} />, { store });
    for (const box of within(screen.getByRole('group', { name: '종료 시간' })).getAllByRole('combobox')) expect(box).toHaveAttribute('aria-invalid', 'true');
  });
});
