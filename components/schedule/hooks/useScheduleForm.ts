"use client";

import { useCallback, useMemo, useRef, useState } from 'react';

import type { Id, LocalDate, Schedule } from '@/types/api';

import { toFormErrors } from '@components/form/serverErrors';

import { isApiError, scheduleApi } from '@utils/api';
import { useUnsavedWarning } from '@utils/hooks/useUnsavedWarning';
import {
  API_FIELD_TO_FORM_FIELD,
  clearFixedErrors,
  createEmptyFormValues,
  isFormChanged,
  scheduleToFormValues,
  shiftEndWithStart,
  toCreateRequest,
  toUpdateRequest,
  validateScheduleForm,
  type ScheduleFormErrors,
  type ScheduleFormField,
  type ScheduleFormValues,
} from '../utils/scheduleFormUtils';

export type ScheduleFormTarget =
  | {
      mode: 'create';
      baseDate: LocalDate;
      startTime?: string;
      /** 시작부터 길이 (분). 없으면 1시간 (D-017). PC에서 끌어 만들면 그 길이 (D-053) */
      durationMinutes?: number;
      /** 빠른 추가 '자세히 입력'으로 넘어온 값 (US-10). 처음 값과 달라 닫을 때 확인을 묻는다 */
      draft?: Partial<ScheduleFormValues>;
    }
  | { mode: 'edit'; schedule: Schedule };

export interface UseScheduleFormOptions {
  target: ScheduleFormTarget;
  /** 저장 성공 (추가·수정) */
  onSaved?: (schedule: Schedule) => void;
  /** 삭제 성공 */
  onDeleted?: (id: Id) => void;
}

/**
 * 일정 입력 창(OV-01, MO-08)의 상태·저장·삭제
 *
 * - 저장 전에 FE에서 먼저 검사하고, 서버 오류(VALIDATION_FAILED)도 칸별로 보여준다.
 * - 수정은 바뀐 필드만 PATCH. 바뀐 것이 없으면 요청 없이 닫는다.
 */
export const useScheduleForm = ({ target, onSaved, onDeleted }: UseScheduleFormOptions) => {
  // 1. State
  const [initialValues] = useState<ScheduleFormValues>(() =>
    target.mode === 'edit'
      ? scheduleToFormValues(target.schedule)
      : createEmptyFormValues(target.baseDate, target.startTime, new Date(), target.durationMinutes)
  );
  const [values, setValues] = useState<ScheduleFormValues>(() =>
    target.mode === 'create' && target.draft ? { ...initialValues, ...target.draft } : initialValues
  );
  const [errors, setErrors] = useState<ScheduleFormErrors>({});
  /** 칸에 속하지 않는 오류 (네트워크, 404 등) */
  const [formError, setFormError] = useState<string | null>(null);
  /** 입력이 잘못돼 저장하지 못한 횟수 → 첫 오류 칸으로 (#543) */
  const [failedCount, setFailedCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** 보내는 중. 상태는 다음에 그릴 때 바뀌므로, 그 전에 또 눌러도 한 번만 보내게 바로 막는다 (D-167) */
  const sendingRef = useRef(false);
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);

  const isEdit = target.mode === 'edit';
  const isDirty = useMemo(() => isFormChanged(initialValues, values), [initialValues, values]);
  useUnsavedWarning(isDirty);

  // 2. Handlers
  const setField = useCallback(<K extends ScheduleFormField>(field: K, value: ScheduleFormValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => clearFixedErrors(prev, field));
  }, []);

  /** 시작 날짜·시간을 바꾸면 종료도 같은 길이만큼 옮긴다 */
  const setStart = useCallback((startDate: LocalDate, startTime: string) => {
    setValues((prev) => ({ ...prev, startDate, startTime, ...shiftEndWithStart(prev, startDate, startTime) }));
    // 비어 있는 날짜의 오류는 그 칸을 고를 때까지 남긴다
    setErrors((prev) => ({ ...prev, startDate: startDate ? undefined : prev.startDate, startTime: undefined, endDate: values.endDate ? undefined : prev.endDate, endTime: undefined }));
  }, [values.endDate]);

  /** 시작·종료를 한 번에 (빠른 추가 임시 블록을 끌어서 바꿀 때, D-053) */
  const setTimes = useCallback((times: Pick<ScheduleFormValues, 'startDate' | 'startTime' | 'endDate' | 'endTime'>) => {
    setValues((prev) => ({ ...prev, ...times }));
    setErrors((prev) => ({ ...prev, startDate: undefined, startTime: undefined, endDate: undefined, endTime: undefined }));
  }, []);

  const applyServerError = useCallback((error: unknown) => {
    const next = toFormErrors(error, API_FIELD_TO_FORM_FIELD);
    setErrors(next.errors);
    setFormError(next.formError);
    if (Object.keys(next.errors).length > 0) setFailedCount((count) => count + 1);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (isSubmitting || sendingRef.current) return;
    const validationErrors = validateScheduleForm(values);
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
        const patch = toUpdateRequest(target.schedule, values);
        const saved =
          Object.keys(patch).length > 0 ? await scheduleApi.update(target.schedule.id, patch) : target.schedule;
        onSaved?.(saved);
      } else {
        const saved = await scheduleApi.create(toCreateRequest(values));
        onSaved?.(saved);
      }
    } catch (error) {
      applyServerError(error);
    } finally {
      sendingRef.current = false;
      setIsSubmitting(false);
    }
  }, [applyServerError, isSubmitting, onSaved, target, values]);

  /** 삭제는 두 번 눌러 확인한다 (삭제 → 삭제 확인) */
  const handleDelete = useCallback(async () => {
    if (target.mode !== 'edit' || isSubmitting) return;
    if (!isDeleteConfirming) {
      setIsDeleteConfirming(true);
      return;
    }
    setIsSubmitting(true);
    setFormError(null);
    try {
      await scheduleApi.remove(target.schedule.id);
      onDeleted?.(target.schedule.id);
    } catch (error) {
      setFormError(isApiError(error) ? error.message : '삭제하지 못했어요. 잠시 후 다시 시도하세요.');
      setIsDeleteConfirming(false);
    } finally {
      setIsSubmitting(false);
    }
  }, [isDeleteConfirming, isSubmitting, onDeleted, target]);

  const cancelDeleteConfirm = useCallback(() => setIsDeleteConfirming(false), []);

  // 3. Return
  return useMemo(
    () => ({
      values,
      errors,
      formError,
      failedCount,
      isEdit,
      isDirty,
      isSubmitting,
      isDeleteConfirming,
      setField,
      setStart,
      setTimes,
      handleSubmit,
      handleDelete,
      cancelDeleteConfirm,
    }),
    [values, errors, formError, failedCount, isEdit, isDirty, isSubmitting, isDeleteConfirming, setField, setStart, setTimes, handleSubmit, handleDelete, cancelDeleteConfirm]
  );
};
