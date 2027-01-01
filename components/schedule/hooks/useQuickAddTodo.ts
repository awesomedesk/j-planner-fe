"use client";

import { useCallback, useRef, useState } from 'react';

import type { Todo } from '@/types/api';
import { toFormErrors } from '@components/form/serverErrors';
import {
  TODO_API_FIELD_TO_FORM_FIELD,
  clearFixedTodoErrors,
  toTodoCreateRequest,
  validateTodoForm,
  type TodoFormErrors,
  type TodoFormField,
  type TodoFormValues,
} from '@components/todo/utils/todoFormUtils';

import { todoApi } from '@utils/api';

interface UseQuickAddTodoOptions {
  /** 지금 입력값을 Todo 창과 같은 모양으로 */
  values: TodoFormValues;
  onSaved: (todo: Todo) => void;
}

/**
 * 빠른 추가의 Todo 저장 (US-10, D-167). 입력값은 일정 폼이 갖고, 여기는 Todo로 검사·저장한 결과만 갖는다
 */
export const useQuickAddTodo = ({ values, onSaved }: UseQuickAddTodoOptions) => {
  const [errors, setErrors] = useState<TodoFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** 입력이 잘못돼 저장하지 못한 횟수 → 첫 오류 칸으로 (#543) */
  const [failedCount, setFailedCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** 보내는 중. 상태는 다음에 그릴 때 바뀌므로, 그 전에 또 눌러도 한 번만 보내게 바로 막는다 (D-167) */
  const sendingRef = useRef(false);

  const fail = (next: TodoFormErrors) => {
    setErrors(next);
    if (Object.values(next).some(Boolean)) setFailedCount((count) => count + 1);
  };

  const submit = async () => {
    if (sendingRef.current) return;
    const invalid = validateTodoForm(values);
    setFormError(null);
    fail(invalid);
    if (Object.values(invalid).some(Boolean)) return;
    sendingRef.current = true;
    setIsSubmitting(true);
    try {
      onSaved(await todoApi.create(toTodoCreateRequest(values)));
    } catch (error) {
      const next = toFormErrors(error, TODO_API_FIELD_TO_FORM_FIELD);
      fail(next.errors);
      setFormError(next.formError);
    } finally {
      sendingRef.current = false;
      setIsSubmitting(false);
    }
  };

  /** 고친 칸의 오류만 지운다 */
  const clearError = useCallback((field: TodoFormField) => setErrors((prev) => clearFixedTodoErrors(prev, field)), []);

  return { errors, formError, failedCount, isSubmitting, submit, clearError };
};
