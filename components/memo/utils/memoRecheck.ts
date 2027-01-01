import type { Memo } from '@/types/api';

import { isApiError, memoApi } from '@utils/api';

/** deleted 지움(이미 지워진 것도) / changed 다른 곳에서 바뀌어 안 지움 / typed 확인하는 사이 다시 입력해 안 지움 */
export type MemoRemoveResult = { type: 'deleted' } | { type: 'changed'; memo: Memo } | { type: 'typed' };

/**
 * 모두 비운 사이드바 메모를 지우기 직전에 다시 읽어 비교하기 (D-166, #549)
 * 내가 마지막으로 본 글과 다르면 지우지 않고 최신 메모를 돌려준다. 다시 읽기·삭제의 실패는 던진다 (지우지 않음)
 * @param lastSeen 마지막으로 읽었거나 저장한 메모
 * @param isStillEmpty 다시 읽은 뒤에도 비어 있는지 (그사이 입력한 글을 지우거나 덮지 않게)
 */
export const removeEmptiedMemo = async (lastSeen: Memo, isStillEmpty: () => boolean): Promise<MemoRemoveResult> => {
  try {
    const memo = await memoApi.getById(lastSeen.id);
    if (!isStillEmpty()) return { type: 'typed' };
    if (memo.title !== lastSeen.title || memo.content !== lastSeen.content) return { type: 'changed', memo };
    await memoApi.remove(lastSeen.id);
  } catch (error) {
    if (!isApiError(error) || error.status !== 404) throw error;
  }
  return { type: 'deleted' };
};
