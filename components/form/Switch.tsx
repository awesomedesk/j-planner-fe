import type { InputHTMLAttributes } from 'react';

const SWITCH_CLASS =
  "relative h-7 w-[2.875rem] shrink-0 cursor-pointer appearance-none rounded-full border border-tp-muted bg-tp-line transition-colors checked:border-tp-primary checked:bg-tp-primary " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tp-focus " +
  "after:absolute after:left-0.5 after:top-0.5 after:h-[1.375rem] after:w-[1.375rem] after:rounded-full after:border after:border-tp-muted after:bg-tp-bg after:transition-[left] after:content-[''] checked:after:left-5 checked:after:border-transparent";

/** Switch - 켜고 끄는 스위치 46×28, 글자 크기를 따라 함께 커짐 (달력 설정 다크 모드, 일정 '종일', Todo '시간 지정' — 규칙 v1.11, D-150) */
export default function Switch(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role' | 'className'>) {
  return <input type="checkbox" role="switch" {...props} className={SWITCH_CLASS} />;
}
