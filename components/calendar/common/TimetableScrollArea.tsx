import type { CSSProperties, ReactNode, Ref } from 'react';

interface TimetableScrollAreaProps {
  ref: Ref<HTMLDivElement>;
  onScroll: () => void;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * TimetableScrollArea - 주간·3일·일간 시간표의 스크롤 칸 (US-44, #523)
 * - 일정이 없으면 안에 초점 받을 것이 없어, 칸이 직접 초점을 받아야 키보드로 스크롤할 수 있다.
 *   일정이 늦게 나올 때 초점이 사라지지 않게 일정이 있어도 똑같이 둔다
 * - 이름은 바깥 묶음('주간 시간표')·날짜 칸('9월 25일 (금) 시간표')과 겹치지 않게
 * - 초점선은 시간 글자 배경·블록에 가려 끊기지 않게 내용 위에 따로 그린다 (키보드로 왔을 때만)
 */
export default function TimetableScrollArea({ ref, onScroll, style, children }: TimetableScrollAreaProps) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={ref}
        role="group"
        aria-label="시간대별 일정"
        tabIndex={0}
        data-testid="timetable-scroll"
        onScroll={onScroll}
        className="peer min-h-0 flex-1 overflow-y-auto pt-2 outline-none"
        style={style}
      >
        {children}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 hidden border-2 border-tp-focus peer-focus-visible:block" />
    </div>
  );
}
