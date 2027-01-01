"use client";

import type { Category, Id, LocalDate, Schedule } from '@/types/api';
import Icon from '@components/icons/LineIcon';

import { useFocusAddedItem } from '../hooks/useFocusAddedItem';
import type { DaySchedules } from '../hooks/useDaySchedules';
import DayLoadFailed from './DayLoadFailed';
import EmptyDay from './EmptyDay';
import { listTimeLabel, schedulesOn, stripeColorOf } from '../utils/calendarUtils';
import { useClockText, useTimetableDisplay } from '@utils/hooks/useTimeFormat';
import { safeHttpUrl } from '@utils/url/safeHttpUrl';

interface DayScheduleListProps {
  date: LocalDate;
  /** 그날이 들어 있는 기간의 일정과 받기 상태 (useDaySchedules) */
  day: DaySchedules;
  categoriesById: Map<Id, Category>;
  onOpen: (schedule: Schedule) => void;
  /** 빈 날에 보이는 [일정 추가] → 그 날짜로 일정 추가 창 (US-30 MO-17, #427 ①). 없으면 안내만 */
  onAdd?: (date: LocalDate) => void;
}

/**
 * 링크가 있는 줄이 이 폭보다 좁으면(확대 등) 링크를 시각 줄 오른쪽 위로 올리고 제목이 아랫줄 전체를 쓴다 (#443).
 * 기준 = 띠·시각 + 제목 최소 자리 + 링크가 한 줄에 들어가는 폭. 12시간은 시각이 길어 더 넓다.
 */
const NARROW_LINKED_ROW = {
  '24H': {
    time: '[@container(max-width:170px)]:leading-7',
    title: '[@container(max-width:170px)]:basis-full',
    link: '[@container(max-width:170px)]:absolute [@container(max-width:170px)]:right-0 [@container(max-width:170px)]:top-0 [@container(max-width:170px)]:h-7 [@container(max-width:170px)]:w-6',
  },
  '12H': {
    time: '[@container(max-width:224px)]:leading-7',
    title: '[@container(max-width:224px)]:basis-full',
    link: '[@container(max-width:224px)]:absolute [@container(max-width:224px)]:right-0 [@container(max-width:224px)]:top-0 [@container(max-width:224px)]:h-7 [@container(max-width:224px)]:w-6',
  },
} as const;

/**
 * DayScheduleList - 그날 일정 목록 (모바일 날짜 시트 MO-01 ③, 폴드 오른쪽 패널 FOLD-01)
 * 띠(카테고리 색) · 시각 · 제목. 누르면 일정 수정 창, URL이 있으면 링크 아이콘.
 * 모바일·폴드(768px 미만) 12시간은 '오후 12:30'이 한 줄에 들어가게 시각 칸을 넓히고, 확대 등으로 제목 자리가 모자라면 제목을 아랫줄로 (#443)
 * 빈 날: 받은 것을 알 때만 '이날 일정이 없어요' + [일정 추가] (MO-17). 카테고리 필터 중이면 [필터 해제], 받지 못했으면 [다시 시도] (D-168).
 * 거기서 저장해 버튼이 사라지면 새 일정 항목에 초점 (#443)
 */
export default function DayScheduleList({ date, day, categoriesById, onOpen, onAdd }: DayScheduleListProps) {
  const clock = useClockText();
  const is12H = useTimetableDisplay().timeFormat === '12H';
  const items = schedulesOn(day.schedules, date);
  const isEmpty = items.length === 0;
  const { containerRef: listRef, markAdd } = useFocusAddedItem<HTMLUListElement>(date, !isEmpty);

  if (isEmpty) {
    const add = (on: LocalDate) => {
      markAdd();
      onAdd?.(on);
    };
    if (day.isFailed) return <DayLoadFailed onRetry={day.onRetry} className="py-2" />;
    if (!day.isKnown) return null;
    return <EmptyDay date={date} message="이날 일정이 없어요" isFiltered={day.isFiltered} onAdd={onAdd && add} className="py-2" />;
  }

  return (
    <ul ref={listRef} className="flex flex-col" aria-label="일정 목록">
      {items.map((schedule) => {
        const category = categoriesById.get(schedule.categoryId) ?? null;
        const linkUrl = safeHttpUrl(schedule.url);
        const narrow = linkUrl ? NARROW_LINKED_ROW[is12H ? '12H' : '24H'] : null;
        return (
          <li key={schedule.id} className={narrow ? '[container-type:inline-size]' : ''}>
            <div className="relative flex items-center gap-2">
              <button type="button" onClick={() => onOpen(schedule)} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left text-[13px] max-tablet:flex-wrap max-tablet:gap-y-0 max-tablet:py-1">
                <span
                  className="h-[18px] w-1 shrink-0 rounded-sm shadow-dot-ring"
                  style={{ backgroundColor: stripeColorOf(category) }}
                  aria-hidden="true"
                />
                <span className={`w-10 shrink-0 text-tp-muted ${is12H ? 'max-tablet:w-auto max-tablet:min-w-[5em] max-tablet:whitespace-nowrap' : ''} ${narrow?.time ?? ''}`}>{clock(listTimeLabel(schedule, date))}</span>
                <span className={`min-w-0 flex-1 truncate font-semibold ${is12H ? 'max-tablet:basis-[7em]' : 'max-tablet:basis-[5em]'} ${narrow?.title ?? ''}`}>{schedule.title}</span>
              </button>
              {linkUrl && (
                <a
                  href={linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${schedule.title} 링크 열기`}
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center text-tp-primary ${narrow?.link ?? ''}`}
                >
                  <Icon name="link" size={15} />
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
