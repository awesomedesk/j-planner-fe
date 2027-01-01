"use client";

import { useEffect, useRef } from 'react';

/**
 * 오류가 있는 칸에 붙이는 속성: 칸 아래 오류 문장(`errorId`)을 칸 설명으로 잇는다 (US-44, #543).
 * 이 표시가 있는 칸을 useFirstErrorFocus가 찾는다
 */
export const errorProps = (errorId: string, message?: string) => ({
  'aria-invalid': Boolean(message),
  'aria-describedby': message ? errorId : undefined,
});

/**
 * 저장을 눌렀는데 입력이 잘못됐을 때 맨 위 오류 칸으로 초점을 옮기고 화면 안에 보이게 한다 (US-44, #543)
 * @param failedCount 오류로 저장하지 못한 횟수. 늘어날 때마다 한 번 옮긴다 (고치는 동안에는 옮기지 않는다)
 * @returns 폼에 달 ref. 위에서부터 = 폼 안의 순서
 */
export function useFirstErrorFocus(failedCount: number) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failedCount === 0) return;
    // 버튼에는 aria-invalid를 쓸 수 없어 날짜 버튼·색 버튼은 data-invalid
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
    if (!field) return;
    field.focus({ preventScroll: true });
    // 칸 아래 오류 문장과 아래에 붙은 저장 줄까지 생각해 가운데로
    field.scrollIntoView?.({ block: 'center' });
  }, [failedCount]);
  return formRef;
}
