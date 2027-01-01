import { act, fireEvent } from '@testing-library/react';

/** 화면이 다시 그려지기 전에 저장 버튼을 두 번 누른다 (같은 실행 안, D-169) */
export const pressTwice = (button: HTMLElement) =>
  act(() => {
    button.click();
    button.click();
  });

/** 저장하는 도중에 다시 누르고, 폼도 다시 제출한다 (버튼이 잠겨 있어도 막히는지) */
export const submitAgain = (button: HTMLElement) => {
  button.click();
  fireEvent.submit((button as HTMLButtonElement).form!);
};
