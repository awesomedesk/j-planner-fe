import { useEffect } from 'react';

import { keepDraft } from '@utils/unsavedWarning';

/** 창을 닫을 때 브라우저 경고는 띄우지 않지만(D-142) 앱이 스스로 화면을 새로 열면 안 되는 입력 (카테고리 이름·색, D-180) */
export function useKeepDraft(hasDraft: boolean) {
  useEffect(() => (hasDraft ? keepDraft() : undefined), [hasDraft]);
}
