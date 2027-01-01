"use client";

import { useAppSelector } from '@/app/hooks';
import { selectSettings } from '@store/slices/settingsSlice';

interface TimeSelectProps {
  /** 묶음 이름 (화면 읽기). 선택 상자는 '{label} 오전/오후'·'{label} 시'·'{label} 분' */
  label: string;
  /** `HH:mm` (24시간) */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** 오류 문장의 id. invalid일 때 선택 상자마다 설명으로 잇는다 (#543) */
  errorId?: string;
  className?: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const HOURS_24 = Array.from({ length: 24 }, (_, h) => h);
/** 12시간 시 목록: 12, 1, 2 … 11 */
const HOURS_12 = [12, ...Array.from({ length: 11 }, (_, i) => i + 1)];
/** 분은 00~59 모두 (D-127: 새로 고를 때도 분 단위, 14:07·23:59 그대로) */
const MINUTES = Array.from({ length: 60 }, (_, m) => m);

const SELECT_CLASS =
  'h-10 shrink-0 rounded-lg border border-tp-field-line white-area bg-white text-sm text-ink aria-[invalid=true]:border-danger';

/**
 * TimeSelect - 시간 고르기 (D-040·127, US-26): 브라우저 선택 상자라 키보드·화면 읽기가 안정적이다.
 * 설정의 시간 표시를 따른다 — 24시간 [시 00~23][분 00~59], 12시간 [오전/오후][시 12·1~11][분 00~59].
 * 숫자가 잘리지 않게 상자를 줄이지 않는다. 12시간은 좁거나 글자가 크면 [오전/오후] 아래로 [시 : 분]이 내려간다 (D-168).
 * 값은 늘 `HH:mm`(24시간)으로 주고받고, 처음 그릴 때 값을 바꾸지 않는다.
 */
export default function TimeSelect({ label, value, onChange, invalid = false, errorId, className = '' }: TimeSelectProps) {
  const { timeFormat } = useAppSelector(selectSettings);
  const hour = Number(value.slice(0, 2)) || 0;
  const minute = Number(value.slice(3, 5)) || 0;
  const emit = (h: number, m: number) => onChange(`${pad2(h)}:${pad2(m)}`);
  const isPm = hour >= 12;
  const selectClass = `${SELECT_CLASS} ${timeFormat === '12H' ? 'px-1' : 'px-1.5'}`;
  const error = { 'aria-invalid': invalid, 'aria-describedby': invalid ? errorId : undefined };
  const hour12 = ((hour + 11) % 12) + 1;

  return (
    <div role="group" aria-label={label} data-time-value={value} className={`flex min-w-0 flex-wrap items-center gap-1 ${className}`}>
      {timeFormat === '12H' && (
        <select
          aria-label={`${label} 오전/오후`}
          value={isPm ? 'PM' : 'AM'}
          {...error}
          onChange={(event) => emit((hour % 12) + (event.target.value === 'PM' ? 12 : 0), minute)}
          className={selectClass}
        >
          <option value="AM">오전</option>
          <option value="PM">오후</option>
        </select>
      )}
      <span className="flex items-center gap-1">
        {timeFormat === '12H' ? (
          <select
            aria-label={`${label} 시`}
            value={String(hour12)}
            {...error}
            onChange={(event) => emit((Number(event.target.value) % 12) + (isPm ? 12 : 0), minute)}
            className={selectClass}
          >
            {HOURS_12.map((h) => (
              <option key={h} value={String(h)}>
                {h}
              </option>
            ))}
          </select>
        ) : (
          <select aria-label={`${label} 시`} value={String(hour)} {...error} onChange={(event) => emit(Number(event.target.value), minute)} className={selectClass}>
            {HOURS_24.map((h) => (
              <option key={h} value={String(h)}>
                {pad2(h)}
              </option>
            ))}
          </select>
        )}
        <span aria-hidden="true">:</span>
        <select aria-label={`${label} 분`} value={String(minute)} {...error} onChange={(event) => emit(hour, Number(event.target.value))} className={selectClass}>
          {MINUTES.map((m) => (
            <option key={m} value={String(m)}>
              {pad2(m)}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}
