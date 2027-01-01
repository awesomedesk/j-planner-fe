"use client";

import { DAY_ACTION_CLASS, focusDayHead } from './EmptyDay';

interface DayLoadFailedProps {
  onRetry: () => void;
  className?: string;
}

/** DayLoadFailed - 일정을 받지 못한 날·기간의 안내 + [다시 시도] (#543, D-168). 비어 있다고 하지 않는다 */
export default function DayLoadFailed({ onRetry, className = '' }: DayLoadFailedProps) {
  return (
    <div role="status" className={`flex flex-col items-start gap-2 text-[13px] ${className}`}>
      <p>일정을 불러오지 못했어요. 다시 시도해 주세요.</p>
      <button
        type="button"
        onClick={(event) => {
          focusDayHead(event.currentTarget);
          onRetry();
        }}
        className={DAY_ACTION_CLASS}
      >
        다시 시도
      </button>
    </div>
  );
}
