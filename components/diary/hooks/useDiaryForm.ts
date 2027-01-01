"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { Diary, LocalDate } from '@/types/api';
import { useAppDispatch } from '@/app/hooks';
import { diaryChanged, refreshDiaryMarks } from '@store/slices/diarySlice';
import { showNotice } from '@store/slices/noticeSlice';

import { isApiError } from '@utils/api';
import { useLatest } from '@utils/hooks/useLatest';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';

import { deleteDiaryChecked, saveDiaryChecked, type DiaryConflict } from '../utils/diaryRecheck';
import { DIARY_TOO_LONG_ERROR, validateDiaryContent } from '../utils/diaryUtils';

const SAVE_FAILED = '저장하지 못했어요. 잠시 후 다시 시도하세요.';
const DELETE_FAILED = '삭제하지 못했어요. 잠시 후 다시 시도하세요.';
const checkFailed = (action: DiaryAction) => `저장된 일기를 확인하지 못해 ${action === 'save' ? '저장하지' : '지우지'} 않았어요. 쓴 글은 그대로예요.`;
const CHECKING = '저장된 일기를 확인하고 있어요.';
const KEPT = '저장된 글을 남겼어요.';
/** 지우는 중에 창을 닫아 확인 창을 띄울 수 없을 때 */
const KEPT_ELSEWHERE = '다른 곳에서 바뀐 일기라 지우지 않았어요';

export type DiaryAction = 'save' | 'delete';

interface UseDiaryFormOptions {
  /** 입력 오류·저장 실패 때 초점을 줄 글 칸 */
  contentRef: RefObject<HTMLTextAreaElement | null>;
  onSaved?: (diary: Diary) => void;
  onDeleted?: () => void;
}

/**
 * 일기 쓰기·고치기·지우기 (US-24, 06 일기 창)
 * - 저장 버튼으로만 저장 (자동 저장 없음). 보낸 그대로 PUT (D-032)
 * - 저장·삭제 직전에 다시 읽어, 다른 곳에서 바뀌었으면 보내지 않고 묻는다 (`conflict`, D-166)
 * - 보내는 중 잠금, 실패하면 내용 그대로 + 창 안 오류 (D-079). 413은 따로 안내
 * - 저장·삭제 뒤 펜 표시·사이드바를 바로 고치고(diaryChanged) 펜 표시를 다시 받는다
 */
export const useDiaryForm = (date: LocalDate, initial: Diary | null, { contentRef, onSaved, onDeleted }: UseDiaryFormOptions) => {
  const dispatch = useAppDispatch();
  const [saved, setSaved] = useState<Diary | null>(initial);
  const [content, setContent] = useState(initial?.content ?? '');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  /** 진행 중인 일: 다시 읽기(check) → 보내기(send) */
  const [busy, setBusy] = useState<{ action: DiaryAction; step: 'check' | 'send' } | null>(null);
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);
  const [conflict, setConflict] = useState<(DiaryConflict & { action: DiaryAction }) | null>(null);
  const [notice, setNotice] = useState('');
  /** 끝난 뒤 초점을 둘 곳. 확인 창이 닫히며 돌려주는 초점보다 나중에 옮긴다 */
  const [focusOn, setFocusOn] = useState<{ place: 'content' | 'button' } | null>(null);
  /** 누른 [저장]·[삭제] (좁은 창은 머리 줄, 넓은 창은 아래 줄) */
  const pressedRef = useRef<HTMLElement | null>(null);
  const isBusyRef = useRef(false);
  const isMountedRef = useRef(false);
  const callbacksRef = useLatest({ onSaved, onDeleted });

  const isDirty = content !== (saved?.content ?? '');
  useUnsavedWarning(isDirty);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (focusOn) (focusOn.place === 'content' ? contentRef.current : pressedRef.current)?.focus();
  }, [focusOn, contentRef]);

  const change = useCallback((value: string) => {
    setContent(value);
    setError(null);
    setNotice('');
  }, []);

  /** 저장된 일기(null = 지움)를 화면과 펜 표시·사이드바에 반영 */
  const applySaved = (diary: Diary | null) => {
    setSaved(diary);
    setContent(diary?.content ?? '');
    dispatch(diaryChanged({ date, exists: diary !== null }));
    void dispatch(refreshDiaryMarks());
  };

  const showFailure = (action: DiaryAction, caught: unknown) => {
    if (action === 'delete') {
      setFormError(isApiError(caught) ? caught.message || null : DELETE_FAILED);
      return;
    }
    if (isApiError(caught) && caught.status === 413) setFormError(DIARY_TOO_LONG_ERROR);
    else if (isApiError(caught) && caught.code === 'VALIDATION_FAILED') setError(caught.errors[0]?.message ?? caught.message);
    else setFormError(isApiError(caught) && caught.message ? caught.message : isApiError(caught) ? null : SAVE_FAILED);
    setFocusOn({ place: 'content' });
  };

  /** 다시 읽고 → 같으면 보낸다. base = 열 때의 글, 물은 뒤에는 방금 보여 준 글 */
  const run = async (action: DiaryAction, base: string | null) => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setError(null);
    setFormError(null);
    setNotice('');
    setBusy({ action, step: 'check' });
    const beforeWrite = () => {
      setBusy({ action, step: 'send' });
      // 읽는 동안 작성을 취소하고 나갔으면 저장하지 않는다. 지우기는 이미 확인했으므로 이어서 한다
      return action === 'delete' || isMountedRef.current;
    };
    try {
      const check = { mine: content, base, beforeWrite };
      const result = action === 'save' ? await saveDiaryChecked(date, check) : await deleteDiaryChecked(date, check);
      if (result.type === 'saved' || result.type === 'deleted') {
        applySaved(result.type === 'saved' ? result.diary : null);
        if (!isMountedRef.current) return;
        if (result.type === 'saved') {
          setNotice('저장했어요.');
          callbacksRef.current.onSaved?.(result.diary);
        } else callbacksRef.current.onDeleted?.();
      } else if (!isMountedRef.current) {
        if (action === 'delete') dispatch(showNotice(result.type === 'ask' ? KEPT_ELSEWHERE : DELETE_FAILED, result.type === 'ask' ? 'info' : 'error'));
      } else if (result.type === 'ask') {
        setConflict({ ...result, action });
      } else if (result.type === 'checkFailed') {
        setFormError(checkFailed(action));
        setFocusOn({ place: 'button' });
      }
    } catch (caught) {
      if (isMountedRef.current) showFailure(action, caught);
      else if (action === 'delete') dispatch(showNotice(isApiError(caught) ? caught.message : DELETE_FAILED, 'error'));
    } finally {
      isBusyRef.current = false;
      setBusy(null);
    }
  };

  /** 누른 버튼을 기억하고 초점을 둔다 (Safari는 누른 버튼에 초점을 주지 않는다) */
  const press = (button: HTMLElement) => {
    pressedRef.current = button;
    button.focus();
  };

  const save = async (button: HTMLElement) => {
    if (isBusyRef.current) return;
    const invalid = validateDiaryContent(content);
    if (invalid) {
      setError(invalid);
      setFormError(null);
      setFocusOn({ place: 'content' });
      return;
    }
    press(button);
    await run('save', saved?.content ?? null);
  };

  const requestDelete = (button: HTMLElement) => {
    if (isBusyRef.current) return;
    press(button);
    setIsDeleteConfirming(true);
  };
  const cancelDelete = () => setIsDeleteConfirming(false);
  const confirmDelete = () => {
    setIsDeleteConfirming(false);
    void run('delete', saved?.content ?? null);
  };

  const cancelConflict = () => setConflict(null);
  /** '내 글로 저장'·'새로 저장'·'그래도 지우기': 창을 닫고 방금 본 글 그대로인지 다시 확인 */
  const overwriteSaved = () => {
    if (!conflict) return;
    setConflict(null);
    void run(conflict.action, conflict.saved?.content ?? null);
  };
  /** '저장된 글 남기기': 내 글을 버리고 저장된 상태로. 요청은 보내지 않는다 */
  const keepSaved = () => {
    if (!conflict) return;
    setConflict(null);
    applySaved(conflict.saved);
    setNotice(KEPT);
    setFocusOn({ place: 'content' });
  };

  return {
    content,
    saved,
    error,
    formError,
    isDirty,
    busy,
    /** 확인 중·저장함·남김 안내 (role=status) */
    status: busy?.step === 'check' ? CHECKING : notice,
    isDeleteConfirming,
    conflict,
    change,
    save,
    requestDelete,
    cancelDelete,
    confirmDelete,
    cancelConflict,
    overwriteSaved,
    keepSaved,
  };
};

export type DiaryForm = ReturnType<typeof useDiaryForm>;
