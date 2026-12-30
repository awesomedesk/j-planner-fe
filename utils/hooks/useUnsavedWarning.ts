import { useEffect } from 'react';

import { holdUnsavedWarning } from '@utils/unsavedWarning';

/** 저장하지 않은 글이 있는 동안(hasUnsaved) 창 닫기·새로고침 전에 브라우저 경고를 띄운다 (D-142, #502). 화면이 사라지면 끈다 */
export function useUnsavedWarning(hasUnsaved: boolean) {
  useEffect(() => (hasUnsaved ? holdUnsavedWarning() : undefined), [hasUnsaved]);
}
