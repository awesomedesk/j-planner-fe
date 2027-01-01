"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'react-redux';

import type { Settings, SettingsUpdateRequest } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import Switch from '@components/form/Switch';
import Icon from '@components/icons/LineIcon';
import SidebarItemsEditor from '@components/sidebar/SidebarItemsEditor';
import { noticeOfSaveResult, saveSettingsQuietly, selectSettings, selectSupportsSmallTodoCheckboxes, SETTINGS_RECHECKED, SETTINGS_UNCONFIRMED, type SaveResult } from '@store/slices/settingsSlice';
import type { RootState } from '@store/store';
import { isRequestIntercepted } from '@utils/api';
import { useFocusTrap } from '@utils/hooks/useFocusTrap';
import { COLOR_THEMES, type ColorThemeCode } from '@utils/theme/theme_color';

interface CalendarSettingsPanelProps {
  /** panel = PC 사이드바 자리·태블릿 겹침 / screen = 모바일 전체 화면 (닫기 대신 뒤로) */
  variant: 'panel' | 'screen';
  /** ‹ 설정 및 계정으로 */
  onBack: () => void;
  /** × 닫기 · Esc (panel만. screen의 Esc는 뒤로) */
  onClose: () => void;
  /** 카테고리 관리 › → 기존 카테고리 관리 창 */
  onOpenCategories: () => void;
}

/** 저장 실패를 알릴 때 쓰는 항목 이름 (패널에 보이는 이름 그대로) */
const SETTING_LABEL: Record<keyof SettingsUpdateRequest, string> = {
  weekStartDay: '주 시작 요일',
  showWeekNumbers: '주차 표시',
  startView: '처음 화면',
  timeFormat: '시간 표시',
  slotMinutes: '시간표 칸',
  showSmallTodoCheckboxes: '작은 Todo 체크칸',
  darkMode: '다크 모드',
  colorTheme: '색 테마',
  sidebarOpen: '사이드바 열림',
  sidebarItems: '사이드바 섹션',
};
type SettingName = keyof SettingsUpdateRequest;

/** 항목 이름을 붙여 남기는 안내 (D-149) */
type Problem = Extract<SaveResult, 'failed' | 'unconfirmed' | 'rechecked'>;
const PROBLEM_TEXT: Record<Problem, string> = {
  failed: '저장하지 못해 이전 값으로 되돌렸어요. 다시 바꿔 주세요.',
  unconfirmed: SETTINGS_UNCONFIRMED,
  rechecked: SETTINGS_RECHECKED,
};

type ProblemItem = { name: SettingName; kind: Problem };
const withoutNames = (problems: ProblemItem[], names: SettingName[]) => problems.filter(({ name }) => !names.includes(name));

/** 지금 열려 있는 설정 화면 (없으면 null). 저장 결과가 화면을 닫은 뒤에 올 수 있어 화면 밖에 둔다 */
type ReportResult = (names: SettingName[], result: Problem | 'saved') => void;
const openPanel: { report: ReportResult | null } = { report: null };

/** 스위치 모양 (시안 calendar-settings, #504): 46×28 막대 + 22px 손잡이. 꺼짐·켜짐을 색과 손잡이 자리로 함께 알린다 */
const COLOR_THEME_LABEL: Record<ColorThemeCode, string> = { GREEN: '녹색', BROWN: '갈색', GRAY: '무채색' };

/**
 * CalendarSettingsPanel - 달력 설정 (US-26·27, #396 승인 3dbb81f · 규칙 v1.3·1.3.1)
 * 머리 ‹ 설정 및 계정으로 · 제목(열면 초점) · × 닫기(PC·태블릿만) → 안내 '바꾸면 바로 저장되고 달력에 적용돼요.' + 결과 줄
 * 항목: 주 시작 요일 · 주차 표시 · 처음 화면 · 시간 표시 · 시간표 칸(눈금선) · 작은 Todo 체크칸(서버가 아는 항목일 때만, D-155) · 다크 모드 · 색 테마 · 사이드바 섹션(섹션 편집과 같은 행) · 카테고리 관리 ›
 * 바꾸면 그 항목만 바로 저장(SET-05), 거절되면 값이 되돌아가고, 응답이 없으면 다시 읽어 결과 줄에 항목 이름과 함께 알린다 (D-149). 둘러보기는 바꿀 수 없다고 안내하고(#443) 누르면 가입 안내(allowWrite)만
 */
export default function CalendarSettingsPanel({ variant, onBack, onClose, onOpenCategories }: CalendarSettingsPanelProps) {
  const dispatch = useAppDispatch();
  const settings = useAppSelector(selectSettings);
  const hasSmallTodoChoice = useAppSelector(selectSupportsSmallTodoCheckboxes);
  const store = useStore<RootState>();
  // 저장되지 않았거나 확인이 필요한 항목은 다시 바꿀 때까지 남긴다. 다른 항목의 '저장했어요.'가 덮지 않는다 (D-149, #463)
  const [status, setStatus] = useState<{ problems: ProblemItem[]; saved: boolean }>({ problems: [], saved: false });
  const containerRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const name = useId();
  const isScreen = variant === 'screen';

  useFocusTrap(containerRef, isScreen);
  useEffect(() => titleRef.current?.focus(), []);
  // 고르던 선택란이 사라지면(D-155) 초점을 잃지 않게 제목으로
  useLayoutEffect(() => {
    if (!hasSmallTodoChoice && document.activeElement === document.body) titleRef.current?.focus();
  }, [hasSmallTodoChoice]);

  // Esc: 패널은 닫기, 모바일 화면은 뒤로. 다른 창(카테고리 관리 등)이 떠 있으면 그 창이 먼저
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const otherModal = Array.from(document.querySelectorAll('[aria-modal="true"], [role="alertdialog"]')).some(
        (el) => !containerRef.current?.contains(el) && el !== containerRef.current
      );
      if (otherModal) return;
      if (isScreen) onBack();
      else onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isScreen, onBack, onClose]);

  // 결과는 열려 있는 화면이 받는다. 닫았다가 다시 열었으면 새로 연 화면이 받는다 (#521)
  useEffect(() => {
    const report: ReportResult = (names, result) =>
      setStatus((prev) => {
        if (result === 'saved') return { ...prev, saved: true };
        const others = withoutNames(prev.problems, names).map((problem) =>
          // 다시 읽었으면 전에 확인하지 못한 항목도 함께 맞춰졌다 (읽은 설정에 없던 작은 Todo 체크칸은 아직 모른다, D-155)
          result === 'rechecked' &&
          problem.kind === 'unconfirmed' &&
          (problem.name !== 'showSmallTodoCheckboxes' || selectSupportsSmallTodoCheckboxes(store.getState()))
            ? { ...problem, kind: result }
            : problem
        );
        return { problems: [...others, ...names.map((name) => ({ name, kind: result }))], saved: false };
      });
    openPanel.report = report;
    return () => {
      if (openPanel.report === report) openPanel.report = null;
    };
  }, [store]);

  const save = async (patch: SettingsUpdateRequest) => {
    const names = Object.keys(patch) as SettingName[];
    setStatus((prev) => {
      const problems = withoutNames(prev.problems, names);
      return problems.length < prev.problems.length ? { problems, saved: false } : prev;
    });
    const result: SaveResult = await dispatch(saveSettingsQuietly(patch)).unwrap();
    // 같은 항목을 또 바꿨으면 마지막 요청의 결과만 알린다
    if (result === 'superseded' || result === 'blocked') return;
    if (openPanel.report) return openPanel.report(names, result);
    // 설정 화면을 떠났으면 화면 알림으로 (D-149, #521)
    const notice = noticeOfSaveResult(result);
    if (notice) dispatch(notice);
  };

  const head = (
    <header className={`flex h-[52px] shrink-0 items-center gap-1 px-2 ${isScreen ? 'bg-tp-primary text-tp-on-primary' : 'border-b border-tp-line'}`}>
      <button type="button" aria-label="설정 및 계정으로" onClick={onBack} className="inline-flex h-11 w-11 items-center justify-center rounded-lg">
        <Icon name="chevronLeft" size={20} />
      </button>
      <h2 ref={titleRef} id={titleId} tabIndex={-1} className="flex-1 text-[17px] font-bold outline-none">
        달력 설정
      </h2>
      {!isScreen && (
        <button type="button" aria-label="달력 설정 닫기" onClick={onClose} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-tp-muted hover:bg-tp-panel">
          <Icon name="close" size={18} />
        </button>
      )}
    </header>
  );

  const body = (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-1">
        <p className="text-[13px] text-tp-muted">
          {isRequestIntercepted() ? '둘러보기에서는 달력 설정을 바꿀 수 없어요.' : '바꾸면 바로 저장되고 달력에 적용돼요.'}
        </p>
        <div role="status" aria-live="polite" className="flex flex-col gap-1 text-[13px] font-semibold text-tp-primary empty:hidden">
          {status.problems.length === 0 && status.saved && '저장했어요.'}
          {(Object.keys(PROBLEM_TEXT) as Problem[]).map((kind) => {
            const names = status.problems.filter((problem) => problem.kind === kind).map(({ name }) => SETTING_LABEL[name]);
            if (names.length === 0) return null;
            return (
              <p key={kind} className={kind === 'rechecked' ? undefined : 'text-tp-danger'}>
                {`${names.join(', ')}: ${PROBLEM_TEXT[kind]}`}
              </p>
            );
          })}
        </div>
      </div>
      <Choices
        legend="주 시작 요일"
        name={`${name}-week`}
        value={settings.weekStartDay}
        options={[
          { value: 'SUN', label: '일요일' },
          { value: 'MON', label: '월요일' },
        ]}
        onChange={(weekStartDay) => void save({ weekStartDay })}
      />
      {/* 주차 표시: 월간 주차 열과 PC 주간 머리에 함께 (D-130·136, #458 v1.8) */}
      <Choices
        legend="주차 표시"
        name={`${name}-week-numbers`}
        value={settings.showWeekNumbers ? 'SHOW' : 'HIDE'}
        options={[
          { value: 'SHOW', label: '표시' },
          { value: 'HIDE', label: '숨김' },
        ]}
        onChange={(choice) => void save({ showWeekNumbers: choice === 'SHOW' })}
      />
      <Choices
        legend="처음 화면"
        name={`${name}-start`}
        vertical
        value={settings.startView}
        options={[
          { value: 'MONTH', label: '월간' },
          { value: 'WEEK', label: '주간' },
          { value: 'DAY', label: '일간' },
          { value: 'LAST', label: '마지막에 본 화면', note: '이 기기에서만' },
        ]}
        onChange={(startView) => void save({ startView })}
      />
      <Choices
        legend="시간 표시"
        name={`${name}-time`}
        value={settings.timeFormat}
        options={[
          { value: '24H', label: '24시간', note: '13:00' },
          { value: '12H', label: '12시간', note: '오후 1:00' },
        ]}
        onChange={(timeFormat) => void save({ timeFormat })}
      />
      <Choices
        legend="시간표 칸"
        legendNote="주·일간 눈금선 간격"
        name={`${name}-slot`}
        value={String(settings.slotMinutes)}
        options={[
          { value: '30', label: '30분' },
          { value: '60', label: '1시간' },
        ]}
        onChange={(slot) => void save({ slotMinutes: Number(slot) as Settings['slotMinutes'] })}
      />
      {hasSmallTodoChoice && (
        <Choices
          legend="작은 Todo 체크칸"
          legendNote="주·일간 시간표"
          description="좁거나 낮은 블록의 작은 체크칸이에요. 숨기면 블록을 눌러 수정 창에서 완료해요."
          name={`${name}-small-todo`}
          value={settings.showSmallTodoCheckboxes ? 'SHOW' : 'HIDE'}
          options={[
            { value: 'SHOW', label: '표시' },
            { value: 'HIDE', label: '숨김' },
          ]}
          onChange={(choice) => void save({ showSmallTodoCheckboxes: choice === 'SHOW' })}
        />
      )}
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">
        다크 모드
        <Switch
          checked={settings.darkMode}
          onChange={(event) => void save({ darkMode: event.target.checked })}
        />
      </label>
      <Choices
        legend="색 테마"
        name={`${name}-theme`}
        value={settings.colorTheme}
        options={(Object.keys(COLOR_THEME_LABEL) as ColorThemeCode[]).map((code) => ({
          value: code,
          label: COLOR_THEME_LABEL[code],
          swatch: [COLOR_THEMES[code].Theme1, COLOR_THEMES[code].Theme2],
        }))}
        onChange={(colorTheme) => void save({ colorTheme })}
      />
      <section aria-labelledby={`${titleId}-side`} className="flex flex-col gap-2">
        <h3 id={`${titleId}-side`} className="text-sm font-bold">
          사이드바 섹션
        </h3>
        <p className="text-[13px] text-tp-muted">날짜 패널의 ‘섹션 편집’과 같은 설정이에요.</p>
        <SidebarItemsEditor items={settings.sidebarItems} onChange={(sidebarItems) => void save({ sidebarItems })} />
      </section>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => {
          // iOS Safari는 버튼을 눌러도 초점을 주지 않는다 → 창을 닫을 때 돌아올 자리를 먼저 잡아 둔다 (#504)
          event.currentTarget.focus();
          onOpenCategories();
        }}
        className="flex min-h-11 items-center justify-between rounded-xl border border-tp-line bg-tp-panel px-3 text-sm font-semibold"
      >
        카테고리 관리
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );

  if (isScreen) {
    return (
      <section
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        // 카테고리 관리 창(DialogFrame z-50)이 이 화면 위에 열린다 → 같은 층, 문서 순서로 창이 앞 (#504)
        className="fixed inset-0 z-50 flex flex-col bg-tp-bg text-tp-text"
      >
        {head}
        {body}
      </section>
    );
  }
  return (
    <section ref={containerRef} aria-labelledby={titleId} className="flex h-full w-[330px] shrink-0 flex-col border-l border-tp-line bg-tp-bg text-tp-text wide:w-[360px]">
      {head}
      {body}
    </section>
  );
}

interface ChoicesProps<T extends string> {
  legend: string;
  legendNote?: string;
  /** 선택지 아래 설명 한 줄 */
  description?: string;
  name: string;
  value: T;
  options: { value: T; label: string; note?: string; swatch?: [string, string] }[];
  vertical?: boolean;
  onChange: (value: T) => void;
}

/** 둘~넷 중 하나 고르기 (나란히 선택 버튼 / 처음 화면은 세로 목록, v1.3) */
function Choices<T extends string>({ legend, legendNote, description, name, value, options, vertical = false, onChange }: ChoicesProps<T>) {
  const descriptionId = useId();
  return (
    <fieldset aria-describedby={description && descriptionId} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-bold">
        {legend}
        {legendNote && ' '}
        {legendNote && <small className="text-xs font-medium text-tp-muted">{legendNote}</small>}
      </legend>
      {/*
        좁은 패널(330px·태블릿 겹침·모바일)에서도 이름이 글자 단위로 끊기지 않게 (#443 PO·대표님 2026-12-05):
        이름·보조 글자는 각자 줄바꿈 없음, 나란한 선택지는 자리가 모자라면 칸 단위로 다음 줄로 (auto-fit)
      */}
      <div
        data-choices={vertical ? 'list' : 'wrap'}
        className={vertical ? 'flex flex-col gap-1' : 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-1.5'}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
              option.value === value ? 'border-tp-primary bg-tp-panel font-bold' : 'border-tp-line font-medium'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="shrink-0 accent-tp-primary"
            />
            <span className={`flex min-w-0 leading-tight ${option.swatch || (option.note && !vertical) ? 'flex-col items-start gap-0.5' : 'items-baseline gap-1.5'}`}>
              {option.swatch && <Swatch colors={option.swatch} />}
              <span className="whitespace-nowrap">{option.label}</span>
              {option.note && ' '}
              {option.note && <small className="whitespace-nowrap text-xs font-normal text-tp-muted">{option.note}</small>}
            </span>
          </label>
        ))}
      </div>
      {description && (
        <p id={descriptionId} className="text-[13px] text-tp-muted">
          {description}
        </p>
      )}
    </fieldset>
  );
}

function Swatch({ colors }: { colors: [string, string] }): ReactNode {
  // 테마 미리보기 색 (데이터 색이라 인라인, CLAUDE.md 테마 규칙)
  return (
    <span aria-hidden="true" className="inline-flex h-3.5 w-7 shrink-0 overflow-hidden rounded">
      <span className="flex-1" style={{ backgroundColor: colors[0] }} />
      <span className="flex-1" style={{ backgroundColor: colors[1] }} />
    </span>
  );
}
