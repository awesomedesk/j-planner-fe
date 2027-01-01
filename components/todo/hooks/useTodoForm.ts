"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Id, LocalDate, Todo, TodoType } from '@/types/api';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { toFormErrors } from '@components/form/serverErrors';
import { selectTodoById, setTodoCompleted } from '@store/slices/todoSlice';

import { isApiError, todoApi } from '@utils/api';
import { DEFAULT_WEEK_START, type WeekStartDay } from '@utils/date/dateUtils';
import { useLatest } from '@utils/hooks/useLatest';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';

import {
  TODO_API_FIELD_TO_FORM_FIELD,
  changeTodoType,
  clearFixedTodoErrors,
  createEmptyTodoValues,
  isTodoFormChanged,
  setTodoDate,
  todoToFormValues,
  toTodoCreateRequest,
  toTodoUpdateRequest,
  validateTodoForm,
  type TodoFormErrors,
  type TodoFormField,
  type TodoFormValues,
} from '../utils/todoFormUtils';

/**
 * 새 Todo 또는 수정할 Todo.
 * `withTime`: 시간 미지정 Todo에 시간을 정하러 열 때(US-18) '시간 지정'을 켠 채 연다. 켠 것도 바뀐 내용 (D-037)
 */
export type TodoFormTarget =
  | {
      mode: 'create';
      baseDate: LocalDate;
      /** 빠른 추가 '자세히 입력'(D-167): 빠른 추가를 열었을 때의 값과 쓴 값. 둘이 다르면 닫을 때 확인을 묻는다 */
      initial?: TodoFormValues;
      draft?: TodoFormValues;
    }
  | { mode: 'edit'; todo: Todo; withTime?: boolean };

interface UseTodoFormOptions {
  target: TodoFormTarget;
  /** 주간 목표의 주 시작 요일. 설정 연결은 US-26 (그 전에는 기본 일요일) */
  weekStart?: WeekStartDay;
  /** 완료만 바꾸고 고친 것이 없을 때 창을 닫는다 (D-151) */
  onClose?: () => void;
  onSaved?: (todo: Todo) => void;
  onDeleted?: (id: Id) => void;
}

/**
 * Todo 입력 창(OV-02, MO-09)의 상태·저장·삭제 (US-12)
 * 일정 입력 창(useScheduleForm)과 같은 흐름: FE 검사 → 저장, 서버 오류는 칸별로. 수정은 바뀐 필드만 PATCH
 * 완료·완료 취소는 저장과 따로 바로 반영한다 (useTodoCompletion, D-151)
 */
export const useTodoForm = ({ target, weekStart = DEFAULT_WEEK_START, onClose, onSaved, onDeleted }: UseTodoFormOptions) => {
  const [initialValues] = useState<TodoFormValues>(() =>
    target.mode === 'edit' ? todoToFormValues(target.todo) : (target.initial ?? createEmptyTodoValues(target.baseDate))
  );
  /** 창을 열었을 때의 값 ('시간 지정'을 켠 채 열면 처음 값과 다르다) */
  const [openedValues] = useState(() => (target.mode === 'edit' && target.withTime ? { ...initialValues, hasTime: true } : initialValues));
  const [values, setValues] = useState(() => (target.mode === 'create' && target.draft) || openedValues);
  const [errors, setErrors] = useState<TodoFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** 입력이 잘못돼 저장하지 못한 횟수 → 첫 오류 칸으로 (#543) */
  const [failedCount, setFailedCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** 저장을 보내는 중. 상태는 다음에 그릴 때 바뀌므로, 그 전에 또 눌러도 한 번만 보내게 바로 막는다 (D-169) */
  const sendingRef = useRef(false);
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);

  const isEdit = target.mode === 'edit';
  const isDirty = useMemo(() => isTodoFormChanged(initialValues, values), [initialValues, values]);
  // 브라우저 경고는 사용자가 직접 바꾼 것이 있을 때만
  useUnsavedWarning(isDirty && isTodoFormChanged(openedValues, values));

  const completion = useTodoCompletion({ todo: target.mode === 'edit' ? target.todo : null, isDirty, isBlocked: isSubmitting, onClose });
  /** 저장·삭제·완료 요청은 한 번에 하나만 (D-151) */
  const isBusy = isSubmitting || completion.isCompleting;

  const setField = useCallback(<K extends TodoFormField>(field: K, value: TodoFormValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => clearFixedTodoErrors(prev, field));
  }, []);

  const clearDateErrors = () => setErrors((prev) => ({ ...prev, startDate: undefined, endDate: undefined }));

  const setType = useCallback(
    (type: TodoType) => {
      setValues((prev) => changeTodoType(prev, type, weekStart));
      clearDateErrors();
    },
    [weekStart]
  );

  const setDate = useCallback(
    (date: string) => {
      if (!date) return;
      setValues((prev) => setTodoDate(prev, date, weekStart));
      clearDateErrors();
    },
    [weekStart]
  );

  const handleSubmit = useCallback(async () => {
    if (isBusy || sendingRef.current) return;
    const validationErrors = validateTodoForm(values);
    setErrors(validationErrors);
    setFormError(null);
    if (Object.values(validationErrors).some(Boolean)) {
      setFailedCount((count) => count + 1);
      return;
    }

    sendingRef.current = true;
    setIsSubmitting(true);
    try {
      if (target.mode === 'edit') {
        const patch = toTodoUpdateRequest(target.todo, values);
        onSaved?.(Object.keys(patch).length > 0 ? await todoApi.update(target.todo.id, patch) : target.todo);
      } else {
        onSaved?.(await todoApi.create(toTodoCreateRequest(values)));
      }
    } catch (error) {
      const next = toFormErrors(error, TODO_API_FIELD_TO_FORM_FIELD);
      setErrors(next.errors);
      setFormError(next.formError);
      if (Object.keys(next.errors).length > 0) setFailedCount((count) => count + 1);
    } finally {
      sendingRef.current = false;
      setIsSubmitting(false);
    }
  }, [isBusy, onSaved, target, values]);

  /** 삭제는 두 번 눌러 확인 (일정과 같게) */
  const handleDelete = useCallback(async () => {
    if (target.mode !== 'edit' || isBusy) return;
    if (!isDeleteConfirming) {
      setIsDeleteConfirming(true);
      return;
    }
    setIsSubmitting(true);
    setFormError(null);
    try {
      await todoApi.remove(target.todo.id);
      onDeleted?.(target.todo.id);
    } catch (error) {
      setFormError(isApiError(error) ? error.message : '삭제하지 못했어요. 잠시 후 다시 시도하세요.');
      setIsDeleteConfirming(false);
    } finally {
      setIsSubmitting(false);
    }
  }, [isBusy, isDeleteConfirming, onDeleted, target]);

  const cancelDeleteConfirm = useCallback(() => setIsDeleteConfirming(false), []);

  return {
    values,
    errors,
    formError,
    failedCount,
    isEdit,
    isDirty,
    isSubmitting,
    isBusy,
    isDeleteConfirming,
    completion,
    setField,
    setType,
    setDate,
    handleSubmit,
    handleDelete,
    cancelDeleteConfirm,
  };
};

interface UseTodoCompletionOptions {
  /** 수정할 Todo. 새 Todo면 null */
  todo: Todo | null;
  isDirty: boolean;
  /** 저장·삭제 중 */
  isBlocked: boolean;
  onClose?: () => void;
}

/**
 * 수정 창의 '완료로 표시 / 완료 취소' (D-151)
 * - 완료 상태만 바로 저장한다 (목록·시간표도 함께 바뀜). 실패하면 setTodoCompleted가 되돌리고 알린다
 * - 성공했을 때 고친 것이 없으면 창을 닫고, 있으면 창과 입력을 두고 안내한다. 작성을 취소해도 완료는 남는다
 */
function useTodoCompletion({ todo, isDirty, isBlocked, onClose }: UseTodoCompletionOptions) {
  const dispatch = useAppDispatch();
  const todoId = todo?.id ?? null;
  const listed = useAppSelector((state) => (todoId === null ? undefined : selectTodoById(state, todoId)));
  /** 지금 보이는 목록에 없는 Todo면 이 값으로 */
  const [fallback, setFallback] = useState(todo?.completed ?? false);
  const completed = listed?.completed ?? fallback;
  /** 요청을 보낼 때의 상태. 끝날 때까지 버튼 글자를 바꾸지 않는다 */
  const [requestedFrom, setRequestedFrom] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const isCompleting = requestedFrom !== null;
  /** 요청하는 사이에 고쳤을 수도, 창을 닫았을 수도 있다 */
  const latest = useLatest({ isDirty, onClose });
  const isOpenRef = useRef(false);
  useEffect(() => {
    isOpenRef.current = true;
    return () => {
      isOpenRef.current = false;
    };
  }, []);

  const toggle = async () => {
    if (todoId === null || isBlocked || isCompleting) return;
    const next = !completed;
    setRequestedFrom(completed);
    setMessage(null);
    const result = await dispatch(setTodoCompleted({ id: todoId, completed: next }));
    if (!isOpenRef.current) return;
    setRequestedFrom(null);
    if (!setTodoCompleted.fulfilled.match(result)) return;
    setFallback(next);
    if (latest.current.isDirty) setMessage(`${next ? '완료했어요.' : '완료를 취소했어요.'} 고친 내용은 아직 저장하지 않았어요.`);
    else latest.current.onClose?.();
  };

  return {
    isCompleted: requestedFrom ?? completed,
    isCompleting,
    /** 고친 내용을 되돌려 놓으면 안내도 지운다 */
    message: isDirty ? message : null,
    toggle,
  };
}

export type TodoForm = ReturnType<typeof useTodoForm>;
