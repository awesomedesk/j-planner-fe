"use client";

import DiaryConflictConfirm from './DiaryConflictConfirm';
import DiaryDeleteConfirm from './DiaryDeleteConfirm';
import type { DiaryForm } from './hooks/useDiaryForm';

/** 일기 창·모바일 일기 탭이 같이 쓰는 확인 창: 삭제 확인, 다른 곳에서 바뀐 일기 (D-166) */
export default function DiaryConfirms({ form }: { form: DiaryForm }) {
  return (
    <>
      {form.isDeleteConfirming && <DiaryDeleteConfirm onCancel={form.cancelDelete} onConfirm={form.confirmDelete} />}
      {form.conflict && (
        <DiaryConflictConfirm
          conflict={form.conflict}
          mine={form.content}
          onOverwrite={form.overwriteSaved}
          onKeepSaved={form.keepSaved}
          onCancel={form.cancelConflict}
        />
      )}
    </>
  );
}
