"use client";

import { useCallback, useRef, useEffect, useMemo, useState } from 'react';

import type { Category, HexColor, Id } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { fetchCategories, selectCategories } from '@store/slices/categorySlice';

import { categoryApi, isApiError } from '@utils/api';
import { useErrorNotice } from '@utils/hooks/useErrorNotice';
import { useKeepDraft } from '@utils/hooks/useKeepDraft';
import { useLatest } from '@utils/hooks/useLatest';

import { DUPLICATED_NAME_MESSAGE, getMoveAfterId, validateCategoryName, type MoveDirection } from '../utils/categoryUtils';

type CategoryValues = Pick<Category, 'name' | 'color'>;
/**
 * 수정 저장의 결과. 화면이 초점 갈 곳을 정한다
 * - closed: 저장해서 편집이 닫힘 · sending: 이미 보내는 중
 * - open: 편집이 그대로 열려 있거나(입력 확인에 막힘, 보낸 뒤 더 씀) 이미 떠난 편집 · failed: 저장하지 못함
 */
type SaveEditResult = 'closed' | 'sending' | 'open' | 'failed';

/**
 * 카테고리 관리 창(OV-04)의 상태와 동작 (US-04)
 * 바꾼 뒤에는 목록을 다시 받아 순서·연결 개수를 서버 값으로 맞춘다.
 */
export const useCategoryManager = () => {
  // 1. Other hooks
  const dispatch = useAppDispatch();
  const categories = useAppSelector(selectCategories);
  const notifyError = useErrorNotice();

  // 2. State
  const [newName, setNewName] = useState('');
  /** 처음엔 아무 색도 고르지 않은 상태. 안 고르고 추가하면 null (D-037) */
  const [newColor, setNewColor] = useState<HexColor | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<Id | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<HexColor | null>(null);
  /** 서버에 있는 것으로 아는 값. 바뀐 것은 이것과 견준다 — 저장 직후에는 목록이 아직 옛값일 수 있다 (D-178) */
  const [editBase, setEditBase] = useState<CategoryValues | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteConfirmId, setDeleteConfirmId] = useState<Id | null>(null);
  /** 요청을 보내고 있는 것들. 겹쳐 보내도 각자 응답이 올 때까지 잠근다 (#561) */
  const [busyIds, setBusyIds] = useState<ReadonlySet<Id | 'new'>>(new Set());
  const lock = useCallback((id: Id | 'new') => setBusyIds((ids) => new Set(ids).add(id)), []);
  const unlock = useCallback((id: Id | 'new') => setBusyIds((ids) => new Set([...ids].filter((busy) => busy !== id))), []);

  const reload = useCallback(() => dispatch(fetchCategories()), [dispatch]);

  // 창을 열 때마다 새로 받는다: 연결 개수(일정 n · Todo n)는 일정·Todo가 바뀌면 달라지므로 (BE 권장)
  useEffect(() => {
    void reload();
  }, [reload]);

  /** 이름 중복(409)은 칸 아래 문구로, 그 밖의 오류는 짧은 안내로 */
  const handleMutationError = useCallback(
    (error: unknown, setFieldError: (message: string, field: string) => void) => {
      if (isApiError(error) && error.code === 'CATEGORY_NAME_DUPLICATED') {
        setFieldError(DUPLICATED_NAME_MESSAGE, 'name');
        return;
      }
      if (isApiError(error) && error.code === 'VALIDATION_FAILED' && error.errors.length > 0) {
        setFieldError(error.errors[0].message, error.errors[0].field);
        return;
      }
      notifyError(error);
    },
    [notifyError]
  );

  // 3. Handlers
  const changeNewName = useCallback((value: string) => {
    setNewName(value);
    setAddError(null);
  }, []);

  /** 두 번 빠르게 눌러도 한 번만 보낸다 (버튼이 잠기기 전 두 번째 누름, #368) */
  const addingRef = useRef(false);
  /** @returns 추가했으면 true (화면이 이름 칸에 초점을 돌린다) */
  const addCategory = useCallback(async (): Promise<boolean> => {
    if (addingRef.current) return false;
    const message = validateCategoryName(newName, categories);
    if (message) {
      setAddError(message);
      return false;
    }
    addingRef.current = true;
    lock('new');
    try {
      await categoryApi.create({ name: newName.trim(), color: newColor });
      setNewName('');
      setNewColor(null);
      setAddError(null);
      await reload();
      return true;
    } catch (error) {
      handleMutationError(error, setAddError);
      return false;
    } finally {
      addingRef.current = false;
      unlock('new');
    }
  }, [categories, handleMutationError, lock, newColor, newName, reload, unlock]);

  /** 몇 번째 편집인지. 먼저 보낸 저장의 늦은 응답이 그 뒤에 연 편집을 닫거나 오류를 남기지 않게 (#561) */
  const editTurnRef = useRef(0);
  /** 화면이 다시 그려지기 전에 또 저장해도 맞게 견주도록 ref에도 둔다 */
  const editBaseRef = useRef<CategoryValues | null>(null);
  const changeEditBase = useCallback((base: CategoryValues) => {
    editBaseRef.current = base;
    setEditBase(base);
  }, []);
  const latestEdit = useLatest<CategoryValues>({ name: editName, color: editColor });
  const startEdit = useCallback((category: Category) => {
    editTurnRef.current += 1;
    setEditingId(category.id);
    changeEditBase({ name: category.name, color: category.color });
    setEditName(category.name);
    setEditColor(category.color);
    setEditError(null);
    setDeleteConfirmId(null);
  }, [changeEditBase]);

  const cancelEdit = useCallback(() => {
    editTurnRef.current += 1;
    setEditingId(null);
    setEditError(null);
  }, []);

  const changeEditName = useCallback((value: string) => {
    setEditName(value);
    setEditError(null);
  }, []);

  /** 저장을 보내고 있는 카테고리. 화면이 다시 그려지기 전에 또 눌러도 한 번만 보낸다 (D-169, #556) */
  const savingIdsRef = useRef(new Set<Id>());
  const saveEdit = useCallback(async (): Promise<SaveEditResult> => {
    const original = categories.find((c) => c.id === editingId);
    const base = editBaseRef.current;
    if (!original || !base) return 'open';
    if (savingIdsRef.current.has(original.id)) return 'sending';
    const message = validateCategoryName(editName, categories, original.id);
    if (message) {
      setEditError(message);
      return 'open';
    }
    const sent: CategoryValues = { name: editName.trim(), color: editColor };
    const patch = {
      ...(sent.name !== base.name ? { name: sent.name } : {}),
      ...(sent.color !== null && sent.color !== base.color ? { color: sent.color } : {}),
    };
    if (Object.keys(patch).length === 0) {
      cancelEdit();
      return 'closed';
    }
    const turn = editTurnRef.current;
    const isSameEdit = () => editTurnRef.current === turn;
    const isNameKept = () => latestEdit.current.name.trim() === sent.name;
    const isColorKept = () => latestEdit.current.color === sent.color;
    savingIdsRef.current.add(original.id);
    lock(original.id);
    try {
      await categoryApi.update(original.id, patch);
      if (isSameEdit()) {
        if (!isNameKept() || !isColorKept()) {
          // 보낸 뒤 더 쓴 것이 있다: 닫지 않고 그대로 둔다. 저절로 보내지 않고, 목록을 기다리지 않고 다시 저장할 수 있다 (D-178)
          changeEditBase({ ...base, ...patch });
          void reload();
          return 'open';
        }
        cancelEdit();
      }
      await reload();
      return 'closed';
    } catch (error) {
      // 떠난 편집이나 그사이 고친 값에는 보낸 값의 오류를 남기지 않는다 (#561, D-178)
      handleMutationError(error, (text, field) => {
        if (isSameEdit() && (field === 'color' ? isColorKept() : isNameKept())) setEditError(text);
      });
      return isSameEdit() ? 'failed' : 'open';
    } finally {
      savingIdsRef.current.delete(original.id);
      unlock(original.id);
    }
  }, [cancelEdit, categories, changeEditBase, editColor, editName, editingId, handleMutationError, latestEdit, lock, reload, unlock]);

  /** 삭제는 줄에서 한 번 더 확인한다 (확인 / 취소, D-037). @returns 지웠으면 true */
  const deleteCategory = useCallback(
    async (category: Category): Promise<boolean> => {
      if (deleteConfirmId !== category.id) {
        setDeleteConfirmId(category.id);
        cancelEdit();
        return false;
      }
      lock(category.id);
      try {
        await categoryApi.remove(category.id);
        setDeleteConfirmId(null);
        await reload();
        return true;
      } catch (error) {
        notifyError(error);
        return false;
      } finally {
        unlock(category.id);
      }
    },
    [cancelEdit, deleteConfirmId, lock, notifyError, reload, unlock]
  );

  const cancelDelete = useCallback(() => setDeleteConfirmId(null), []);

  const moveCategory = useCallback(
    async (category: Category, direction: MoveDirection) => {
      const afterId = getMoveAfterId(categories, category.id, direction);
      if (afterId === undefined) return;
      lock(category.id);
      try {
        await categoryApi.move(category.id, { afterId });
        await reload();
      } catch (error) {
        notifyError(error);
      } finally {
        unlock(category.id);
      }
    },
    [categories, lock, notifyError, reload, unlock]
  );

  /** 입력하거나 바꾼 것이 있는가 → 닫을 때 "작성을 취소할까요?" (D-037) */
  const isDirty = useMemo(() => {
    if (newName.trim() !== '' || newColor !== null) return true;
    return editingId !== null && editBase !== null && (editName.trim() !== editBase.name || editColor !== editBase.color);
  }, [editBase, editColor, editName, editingId, newColor, newName]);
  useKeepDraft(isDirty);

  // 4. Return
  return {
    categories,
    isDirty,
    newName,
    newColor,
    addError,
    editingId,
    editName,
    editColor,
    editError,
    deleteConfirmId,
    busyIds,
    changeNewName,
    setNewColor,
    addCategory,
    startEdit,
    cancelEdit,
    changeEditName,
    setEditColor,
    saveEdit,
    deleteCategory,
    cancelDelete,
    moveCategory,
  };
};
