"use client";

import { useEffect, useId, useRef } from 'react';

import type { Category, HexColor, Id } from '@/types/api';
import ThemeButton from '@components/button/ThemeButton';
import DialogFrame, { useDialogRequestClose } from '@components/dialog/DialogFrame';
import Icon from '@components/icons/LineIcon';
import { ITEM_COLOR_OPTIONS, itemColorName } from '@components/theme/itemColorOptions';

import { useCategoryManager } from './hooks/useCategoryManager';
import { CATEGORY_NAME_MAX_LENGTH, DEFAULT_CATEGORY_COLOR, getCategoryListColor, getMoveAfterId } from './utils/categoryUtils';

interface CategoryManagerDialogProps {
  onClose: () => void;
}

/**
 * CategoryManagerDialog - 카테고리 관리 창 (US-04)
 * - 600px 이상: 가운데 창 (OV-04). 줄마다 수정·삭제·▲▼
 * - 600px 미만: 전체 화면 (MO-21). 줄에는 수정·▲▼, 삭제는 '수정' 안에서
 * 여는 곳: 카테고리 필터 드롭다운 맨 아래(US-11), 설정(US-26), 모바일 메뉴(US-28)
 */
export default function CategoryManagerDialog({ onClose }: CategoryManagerDialogProps) {
  const manager = useCategoryManager();
  const { categories } = manager;
  const newNameRef = useRef<HTMLInputElement>(null);
  const newNameId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  /** 수정 저장·삭제 취소 뒤 그 줄의 [수정]에 초점 (#368 v1.5, #504) */
  const focusEditId = useRef<Id | null>(null);
  useEffect(() => {
    if (focusEditId.current === null) return;
    const button = document.querySelector<HTMLElement>(`[data-category-edit="${focusEditId.current}"]`);
    // 그사이 다른 칸이나 단추로 갔으면 초점을 가져오지 않는다. 줄이 닫혀 잃은 초점은 body나 창 제목에 있다 (#561)
    if (button && document.activeElement?.matches('input, button')) {
      focusEditId.current = null;
      return;
    }
    // 저장 중에는 버튼이 잠겨 초점이 안 간다 → 실제로 갔을 때만 끝낸다
    button?.focus();
    if (button && document.activeElement === button) focusEditId.current = null;
  }, [categories, manager.editingId, manager.busyIds, manager.deleteConfirmId]);

  return (
    <DialogFrame title="카테고리 관리" onClose={onClose} isDirty={manager.isDirty} footer={<ManagerFooter />}>
      <p className="hidden text-[13px] leading-relaxed text-tp-muted fold:block">
        일정과 Todo가 함께 쓰는 꼬리표예요. 블록 왼쪽 띠는 카테고리 색, 몸통은 항목마다 고른 색(안 고르면 테마색)이에요.
      </p>

      <ul ref={listRef} tabIndex={-1} className="flex flex-col gap-2 outline-none" aria-label="카테고리 목록">
        {categories.map((category) => (
          <li key={category.id}>
            {category.isDefault ? (
              <DefaultCategoryRow category={category} />
            ) : manager.editingId === category.id ? (
              <EditingRow
                category={category}
                manager={manager}
                onSaving={() => (focusEditId.current = category.id)}
                onNotSaved={() => {
                  if (focusEditId.current === category.id) focusEditId.current = null;
                }}
              />
            ) : (
              <CategoryRow
                category={category}
                manager={manager}
                onDeleteCancelled={() => (focusEditId.current = category.id)}
                onDeleted={() => listRef.current?.focus()}
              />
            )}
          </li>
        ))}
      </ul>
      {categories.length > 1 && (
        <p className="hidden text-right text-xs text-tp-muted fold:block">▲▼로 순서를 바꿔요. 필터와 입력 창 목록에도 이 순서로 보여요.</p>
      )}

      {/* '새 카테고리' 한 그룹: 이름 → 색상 → 색 상태 → 미리보기 → [카테고리 추가] (#368 D-111, ef2c8b7 v1.5) */}
      <form
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (await manager.addCategory()) newNameRef.current?.focus();
        }}
      >
        <fieldset className={GROUP_CLASS}>
          <legend className="px-1 text-sm font-bold">새 카테고리</legend>
          <label htmlFor={newNameId} className={LABEL_CLASS}>
            이름
          </label>
          <input
            ref={newNameRef}
            id={newNameId}
            type="text"
            value={manager.newName}
            onChange={(e) => manager.changeNewName(e.target.value)}
            maxLength={CATEGORY_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={Boolean(manager.addError)}
            aria-describedby={manager.addError ? 'category-add-error' : undefined}
            className={NAME_INPUT_CLASS}
          />
          {manager.addError && (
            <p id="category-add-error" className="text-xs text-tp-danger">
              {manager.addError}
            </p>
          )}
          {/* 고른 색을 다시 누르면 선택 해제 → 기본색 (D-039) */}
          <ColorPicker value={manager.newColor} onChange={manager.setNewColor} allowDeselect stateId="category-new-color-state" />
          <p id="category-new-color-state" className="text-xs text-tp-muted">
            {manager.newColor ? `선택: ${itemColorName(manager.newColor)} · 다시 누르면 선택 해제` : `선택 안 함 · 기본색(${itemColorName(DEFAULT_CATEGORY_COLOR)})으로 저장돼요`}
          </p>
          <Preview color={manager.newColor ?? DEFAULT_CATEGORY_COLOR} name={manager.newName.trim() || '새 카테고리'} />
          <ThemeButton type="submit" variant="primary" size="md" disabled={manager.busyIds.has('new')} className="max-fold:w-full fold:self-end">
            카테고리 추가
          </ThemeButton>
        </fieldset>
      </form>
    </DialogFrame>
  );
}

type Manager = ReturnType<typeof useCategoryManager>;

const GROUP_CLASS = 'flex min-w-0 flex-col gap-2 rounded-xl border border-tp-line bg-tp-panel p-3';
const LABEL_CLASS = 'text-[13px] font-semibold';
const NAME_INPUT_CLASS =
  'w-full min-w-0 rounded-lg border border-tp-field-line white-area bg-white px-3 py-2.5 text-sm text-ink outline-none focus:ring-2 focus:ring-inset focus:ring-tp-field-focus aria-[invalid=true]:border-danger';

const ROW_CLASS = 'flex min-h-[46px] items-center gap-2 rounded-[10px] border border-tp-line px-2.5 py-2 fold:gap-2.5 fold:px-3';

function ManagerFooter() {
  const requestClose = useDialogRequestClose();
  return (
    <>
      <span className="text-xs text-tp-muted">삭제하면 연결된 일정·Todo는 미지정으로 옮겨져요.</span>
      <ThemeButton size="md" onClick={requestClose}>
        닫기
      </ThemeButton>
    </>
  );
}

function ColorDot({ color }: { color: HexColor }) {
  return <span className="h-4 w-4 shrink-0 rounded-full shadow-dot-ring fold:h-[18px] fold:w-[18px]" style={{ backgroundColor: color }} aria-hidden="true" />;
}

function NameAndCount({ category }: { category: Category }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col fold:flex-row fold:items-center fold:gap-2.5">
      <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={category.name}>
        {category.name}
      </span>
      <span className="whitespace-nowrap text-[11px] text-tp-muted fold:text-xs">
        일정 {category.scheduleCount} · Todo {category.todoCount}
      </span>
    </div>
  );
}

function DefaultCategoryRow({ category }: { category: Category }) {
  return (
    <div className={`${ROW_CLASS} bg-tp-panel`}>
      <ColorDot color={getCategoryListColor(category)} />
      <NameAndCount category={category} />
      <span className="shrink-0 whitespace-nowrap rounded-full border border-tp-secondary-line bg-tp-bg px-1.5 py-0.5 text-[10px] font-bold text-tp-on-secondary fold:px-2 fold:text-[11px]">
        기본 · 맨 위 고정
      </span>
    </div>
  );
}

interface CategoryRowProps {
  category: Category;
  manager: Manager;
  onDeleteCancelled: () => void;
  onDeleted: () => void;
}

function CategoryRow({ category, manager, onDeleteCancelled, onDeleted }: CategoryRowProps) {
  const isBusy = manager.busyIds.has(category.id);
  const canMoveUp = getMoveAfterId(manager.categories, category.id, 'up') !== undefined;
  const canMoveDown = getMoveAfterId(manager.categories, category.id, 'down') !== undefined;

  if (manager.deleteConfirmId === category.id) {
    return (
      <div className={`${ROW_CLASS} flex-wrap bg-tp-bg`}>
        <ColorDot color={getCategoryListColor(category)} />
        <span className="min-w-0 flex-1 text-sm">
          <b className="font-semibold">{category.name}</b>을(를) 지울까요? 일정 {category.scheduleCount} · Todo {category.todoCount}은 미지정으로
          옮겨져요
        </span>
        <div className="flex gap-1.5">
          <ThemeButton
            variant="danger"
            onClick={async () => {
              if (await manager.deleteCategory(category)) onDeleted();
            }}
            disabled={isBusy}
          >
            확인
          </ThemeButton>
          <ThemeButton
            autoFocus
            onClick={() => {
              onDeleteCancelled();
              manager.cancelDelete();
            }}
          >
            취소
          </ThemeButton>
        </div>
      </div>
    );
  }

  return (
    <div className={`${ROW_CLASS} bg-tp-bg`}>
      <ColorDot color={getCategoryListColor(category)} />
      <NameAndCount category={category} />
      <ThemeButton data-category-edit={category.id} onClick={() => manager.startEdit(category)} disabled={isBusy}>
        수정
      </ThemeButton>
      <ThemeButton
        variant="danger"
        className="hidden px-1.5 fold:inline-flex"
        onClick={() => void manager.deleteCategory(category)}
        disabled={isBusy}
      >
        삭제
      </ThemeButton>
      <span className="inline-flex gap-0.5">
        <ThemeButton
          iconOnly
          className="!h-7 !w-7"
          aria-label={`${category.name} 위로`}
          disabled={!canMoveUp || isBusy}
          onClick={() => void manager.moveCategory(category, 'up')}
        >
          <Icon name="chevronUp" size={14} strokeWidth={2.4} />
        </ThemeButton>
        <ThemeButton
          iconOnly
          className="!h-7 !w-7"
          aria-label={`${category.name} 아래로`}
          disabled={!canMoveDown || isBusy}
          onClick={() => void manager.moveCategory(category, 'down')}
        >
          <Icon name="chevronDown" size={14} strokeWidth={2.4} />
        </ThemeButton>
      </span>
    </div>
  );
}

/** 누른 [저장]이 잠기며 잃은 초점인지. 브라우저에 따라 body·창 제목에 있거나 그 [저장]에 남는다 (D-178) */
const isFocusLost = (field: HTMLInputElement | null) => {
  const active = document.activeElement;
  return !active?.matches('input, button, select, textarea, a') || (active instanceof HTMLButtonElement && active.type === 'submit' && active.form === field?.form);
};

interface EditingRowProps {
  category: Category;
  manager: Manager;
  onSaving: () => void;
  onNotSaved: () => void;
}

function EditingRow({ category, manager, onSaving, onNotSaved }: EditingRowProps) {
  const isBusy = manager.busyIds.has(category.id);
  const nameId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        // 저장하면 목록을 다시 받으며 이 행이 닫힌다 → 그 전에 초점 갈 곳을 알려 두고, 실패하면 지운다
        onSaving();
        const result = await manager.saveEdit();
        if (result === 'open' || result === 'failed') onNotSaved();
        if (result === 'failed' && isFocusLost(nameRef.current)) nameRef.current?.focus();
      }}
    >
      {/* 이름과 색을 같은 편집 그룹에, 저장·취소는 색 아래 마지막 행동 (#368 v1.5) */}
      <fieldset className={GROUP_CLASS}>
        <legend className="px-1 text-sm font-bold">{category.name} 수정</legend>
        <label htmlFor={nameId} className={LABEL_CLASS}>
          이름
        </label>
        <input
          ref={nameRef}
          id={nameId}
          type="text"
          value={manager.editName}
          onChange={(e) => manager.changeEditName(e.target.value)}
          maxLength={CATEGORY_NAME_MAX_LENGTH}
          autoFocus
          aria-invalid={Boolean(manager.editError)}
          aria-describedby={manager.editError ? `${nameId}-error` : undefined}
          className={NAME_INPUT_CLASS}
        />
        {manager.editError && (
          <p id={`${nameId}-error`} className="text-xs text-tp-danger">
            {manager.editError}
          </p>
        )}
        <ColorPicker value={manager.editColor} onChange={manager.setEditColor} />
        <Preview color={manager.editColor ?? DEFAULT_CATEGORY_COLOR} name={manager.editName.trim() || category.name} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* 모바일: 줄에 삭제 버튼이 없어서 수정 안에서 지운다 (MO-21) */}
          <ThemeButton variant="danger" className="mr-auto px-0 fold:hidden" onClick={() => void manager.deleteCategory(category)} disabled={isBusy}>
            카테고리 삭제
          </ThemeButton>
          <ThemeButton onClick={manager.cancelEdit}>취소</ThemeButton>
          <ThemeButton type="submit" variant="primary" disabled={isBusy}>
            저장
          </ThemeButton>
        </div>
      </fieldset>
    </form>
  );
}

interface ColorPickerProps {
  /** null = 아무것도 고르지 않음 (기본색으로 저장·표시) */
  value: HexColor | null;
  onChange: (color: HexColor | null) => void;
  /** 고른 색을 다시 누르면 선택 해제(null) (D-039, 새 카테고리) */
  allowDeselect?: boolean;
  /** 색 상태 문장 id (화면 읽기 설명) */
  stateId?: string;
}

/** 색상 6색 (#368 v1.5): 이름 붙은 버튼, 고르면 ✓와 눌림 — 색만으로 선택을 알리지 않는다. type=button이라 눌러도 전송 없음 */
function ColorPicker({ value, onChange, allowDeselect = false, stateId }: ColorPickerProps) {
  const labelId = useId();
  return (
    <>
      <span id={labelId} className={LABEL_CLASS}>
        색상
      </span>
      <div role="group" aria-labelledby={labelId} aria-describedby={stateId} className="flex flex-wrap items-center gap-2">
        {ITEM_COLOR_OPTIONS.map((color) => {
          const isSelected = value !== null && color.toUpperCase() === value.toUpperCase();
          return (
            <button
              key={color}
              type="button"
              aria-pressed={isSelected}
              aria-label={itemColorName(color)}
              title={itemColorName(color)}
              onClick={() => onChange(isSelected ? (allowDeselect ? null : color) : color)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-base font-bold text-white shadow-dot-ring"
              style={{ backgroundColor: color, boxShadow: isSelected ? `0 0 0 2px #FFFFFF, 0 0 0 4px ${color}` : undefined }}
            >
              {isSelected ? '✓' : ''}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** 미리보기: 색점 + 이름 (빈 이름은 '새 카테고리') */
function Preview({ color, name }: { color: HexColor; name: string }) {
  return (
    <div role="img" aria-label={`미리보기: ${itemColorName(color)} ${name}`} className="flex min-w-0 items-center gap-2 rounded-lg white-area bg-white px-3 py-2">
      <span className="shrink-0 text-xs text-tp-muted" aria-hidden="true">
        미리보기
      </span>
      <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      <b className="min-w-0 truncate text-sm text-ink" aria-hidden="true">
        {name}
      </b>
    </div>
  );
}
