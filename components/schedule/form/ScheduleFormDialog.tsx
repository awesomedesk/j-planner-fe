"use client";

import { useEffect, useId, useRef } from 'react';

import type { Category, Id, Schedule } from '@/types/api';
import ThemeButton from '@components/button/ThemeButton';
import DialogFrame, { useDialogRequestClose } from '@components/dialog/DialogFrame';
import CategorySelect from '@components/form/CategorySelect';
import { ColorPicker, Field, FieldError, LaterFeature } from '@components/form/FormParts';
import { errorProps, useFirstErrorFocus } from '@components/form/useFirstErrorFocus';
import { INPUT_CLASS, PAIR_COLUMN_CLASS, PAIR_ROW_CLASS, timeColumnClass } from '@components/form/formStyles';
import Switch from '@components/form/Switch';
import TimeSelect from '@components/form/TimeSelect';
import { useTimetableDisplay } from '@utils/hooks/useTimeFormat';

import { useScheduleForm, type ScheduleFormTarget } from '../hooks/useScheduleForm';
import { SCHEDULE_COLOR_OPTIONS, TITLE_MAX_LENGTH, URL_MAX_LENGTH } from '../utils/scheduleFormUtils';


export interface ScheduleFormDialogProps {
  /** 새 일정(고른 날짜, 시간표에서 누른 시각) 또는 수정할 일정 */
  target: ScheduleFormTarget;
  /** 카테고리 목록 (미지정 맨 위 + 사용자 순서) */
  categories: Category[];
  onClose: () => void;
  onSaved?: (schedule: Schedule) => void;
  onDeleted?: (id: Id) => void;
}

/**
 * ScheduleFormDialog - 일정 추가·수정 창
 *
 * - 600px 이상: 화면 가운데 창 (OV-01, D-017)
 * - 600px 미만: 전체 화면, 위에 ‹ 뒤로 / 제목 / 저장 (MO-08)
 * - 바꾼 것이 있으면 닫기 전에 "작성을 취소할까요?" (D-037)
 * - 저장을 눌렀는데 입력이 잘못됐으면 맨 위 오류 칸으로 (US-44, #543)
 * - 반복·이동시간은 첫 배포 이후라 자리만 표시 (D-008, D-021)
 */
export default function ScheduleFormDialog({ target, categories, onClose, onSaved, onDeleted }: ScheduleFormDialogProps) {
  const form = useScheduleForm({ target, onSaved, onDeleted });
  const { values, errors } = form;
  const { timeFormat } = useTimetableDisplay();
  const columnClass = timeFormat === '12H' ? timeColumnClass(timeFormat) : PAIR_COLUMN_CLASS;
  const formId = useId();
  const titleInputRef = useRef<HTMLInputElement>(null);
  const formRef = useFirstErrorFocus(form.failedCount);
  const startError = errors.startDate ?? errors.startTime;
  const endError = errors.endDate ?? errors.endTime;

  // 첫 초점은 제목 칸. 연 자리를 기억했다가 돌려주는 것은 DialogFrame이 맡는다 (D-135 #462, #509)
  useEffect(() => {
    titleInputRef.current?.focus();
  }, []);

  return (
    <DialogFrame
      title={form.isEdit ? '일정 수정' : '일정 추가'}
      onClose={onClose}
      isDirty={form.isDirty}
      mobileHeaderAction={
        <button data-save-button type="submit" form={formId} disabled={form.isSubmitting} className="h-11 min-w-11 px-2 text-[15px] font-bold disabled:opacity-60">
          저장
        </button>
      }
      footer={<ScheduleFormFooter formId={formId} form={form} />}
    >
      <form
        ref={formRef}
        id={formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Field label="제목" htmlFor="schedule-title" error={errors.title}>
          <input
            ref={titleInputRef}
            id="schedule-title"
            type="text"
            value={values.title}
            maxLength={TITLE_MAX_LENGTH}
            onChange={(e) => form.setField('title', e.target.value)}
            {...errorProps('schedule-title-error', errors.title)}
            className={INPUT_CLASS}
          />
        </Field>

        {/* 시작·종료 (종일이면 시간 칸 숨김). 시작을 바꾸면 종료도 따라 움직인다 */}
        <div className={PAIR_ROW_CLASS}>
          <div className={columnClass}>
            <span className="text-[13px] font-semibold">시작</span>
            <input
              type="date"
              aria-label="시작 날짜"
              value={values.startDate}
              onChange={(e) => form.setStart(e.target.value, values.startTime)}
              // 종일이면 시간 칸이 없어 시간 오류도 날짜 칸에 잇는다
              {...errorProps('schedule-start-error', values.allDay ? startError : errors.startDate)}
              className={INPUT_CLASS}
            />
            {!values.allDay && (
              <TimeSelect
                label="시작 시간"
                value={values.startTime}
                onChange={(time) => form.setStart(values.startDate, time)}
                invalid={Boolean(errors.startTime)}
                errorId="schedule-start-error"
              />
            )}
            <FieldError id="schedule-start-error" message={startError} />
          </div>
          <div className={columnClass}>
            <span className="text-[13px] font-semibold">종료</span>
            <input
              type="date"
              aria-label="종료 날짜"
              value={values.endDate}
              min={values.startDate}
              onChange={(e) => form.setField('endDate', e.target.value)}
              {...errorProps('schedule-end-error', values.allDay ? endError : errors.endDate)}
              className={INPUT_CLASS}
            />
            {!values.allDay && (
              <TimeSelect label="종료 시간" value={values.endTime} onChange={(time) => form.setField('endTime', time)} invalid={Boolean(errors.endTime)} errorId="schedule-end-error" />
            )}
            <FieldError id="schedule-end-error" message={endError} />
          </div>
        </div>

        <div className="flex w-fit items-center gap-2 text-sm">
          <Switch aria-label="종일" checked={values.allDay} onChange={(event) => form.setField('allDay', event.target.checked)} />
          <span aria-hidden="true">종일</span>
        </div>

        <Field label="카테고리" htmlFor="schedule-category" error={errors.categoryId}>
          <CategorySelect
            id="schedule-category"
            categories={categories}
            value={values.categoryId}
            onChange={(categoryId) => form.setField('categoryId', categoryId)}
            error={errors.categoryId}
            errorId="schedule-category-error"
          />
        </Field>

        <ColorPicker legend="일정 색" options={SCHEDULE_COLOR_OPTIONS} value={values.color} onChange={(color) => form.setField('color', color)} error={errors.color} />

        <Field label="장소" htmlFor="schedule-location" error={errors.locationName}>
          <input
            id="schedule-location"
            type="text"
            value={values.locationName}
            onChange={(e) => form.setField('locationName', e.target.value)}
            {...errorProps('schedule-location-error', errors.locationName)}
            className={INPUT_CLASS}
          />
        </Field>

        <Field label="URL" htmlFor="schedule-url" error={errors.url}>
          <input
            id="schedule-url"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={values.url}
            maxLength={URL_MAX_LENGTH}
            onChange={(e) => form.setField('url', e.target.value)}
            {...errorProps('schedule-url-error', errors.url)}
            className={INPUT_CLASS}
          />
        </Field>

        <Field label="메모" htmlFor="schedule-description" error={errors.description}>
          <textarea
            id="schedule-description"
            value={values.description}
            onChange={(e) => form.setField('description', e.target.value)}
            {...errorProps('schedule-description-error', errors.description)}
            rows={3}
            className={`${INPUT_CLASS} resize-none`}
          />
        </Field>

        {/* 첫 배포 이후 기능: 자리만 (D-008) */}
        <div className="flex flex-col gap-1.5">
          <LaterFeature label="반복" />
          <div className="hidden fold:block">
            <LaterFeature label="이동시간 (앞 / 뒤)" />
          </div>
        </div>

        {form.formError && (
          <p role="alert" className="whitespace-pre-line text-sm text-tp-danger">
            {form.formError}
          </p>
        )}

        {/* 모바일: 삭제는 본문 맨 아래 (MO-08) */}
        {form.isEdit && (
          <div className="flex items-center gap-3 fold:hidden">
            <ThemeButton variant="danger" className="px-0" onClick={() => void form.handleDelete()} disabled={form.isSubmitting}>
              {form.isDeleteConfirming ? '일정 삭제 확인' : '일정 삭제'}
            </ThemeButton>
            {form.isDeleteConfirming && <ThemeButton onClick={form.cancelDeleteConfirm}>취소</ThemeButton>}
          </div>
        )}
      </form>
    </DialogFrame>
  );
}

// ---------------------------------------------------------------- 작은 부품

type ScheduleForm = ReturnType<typeof useScheduleForm>;

/** 아래 버튼 줄 (600px 이상): 삭제 | 취소 · 저장 */
function ScheduleFormFooter({ formId, form }: { formId: string; form: ScheduleForm }) {
  const requestClose = useDialogRequestClose();
  return (
    <>
      <div className="flex items-center gap-3">
        {form.isEdit && (
          <ThemeButton variant="danger" className="px-0" onClick={() => void form.handleDelete()} disabled={form.isSubmitting}>
            {form.isDeleteConfirming ? '삭제 확인' : '삭제'}
          </ThemeButton>
        )}
        {form.isDeleteConfirming && <ThemeButton onClick={form.cancelDeleteConfirm}>취소</ThemeButton>}
      </div>
      <div className="flex gap-2">
        <ThemeButton size="md" onClick={requestClose}>
          취소
        </ThemeButton>
        <ThemeButton data-save-button type="submit" form={formId} size="md" variant="primary" disabled={form.isSubmitting}>
          {form.isSubmitting ? '저장 중…' : '저장'}
        </ThemeButton>
      </div>
    </>
  );
}
