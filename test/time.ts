import { fireEvent, screen, within } from '@testing-library/react';

/** 시간 선택(TimeSelect, D-127)이 있는 범위: screen 또는 within(...) */
type Scope = Pick<typeof screen, 'getByRole'>;

/** 시간 선택 묶음(role=group, 이름 = '시작 시간' 등)의 지금 값 `HH:mm` */
export const timeValue = (scope: Scope, label: string) => scope.getByRole('group', { name: label }).getAttribute('data-time-value');

/** 시간 선택을 `HH:mm`으로 바꾼다 (12시간이면 오전/오후·시·분, 24시간이면 시·분 순서로 고른다) */
export const setTime = (scope: Scope, label: string, hhmm: string) => {
  const group = within(scope.getByRole('group', { name: label }));
  const hour = Number(hhmm.slice(0, 2));
  const minute = Number(hhmm.slice(3, 5));
  const ampm = group.queryByRole('combobox', { name: `${label} 오전/오후` });
  if (ampm) {
    fireEvent.change(ampm, { target: { value: hour < 12 ? 'AM' : 'PM' } });
    fireEvent.change(group.getByRole('combobox', { name: `${label} 시` }), { target: { value: String(((hour + 11) % 12) + 1) } });
  } else {
    fireEvent.change(group.getByRole('combobox', { name: `${label} 시` }), { target: { value: String(hour) } });
  }
  fireEvent.change(group.getByRole('combobox', { name: `${label} 분` }), { target: { value: String(minute) } });
};
