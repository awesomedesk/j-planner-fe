import type { Diary, LocalDate } from '@/types/api';

import { diaryApi, isApiError } from '@utils/api';

/**
 * 일기를 저장하거나 지우기 직전에 다시 읽어 비교하기 (D-166, #549)
 * - 일기는 글 전체를 덮어쓰므로, 다른 곳에서 바뀌었으면 보내지 않고 묻는다
 * - 비교는 글로 한다. 저장 시각은 초 단위라 같은 초의 변경을 놓친다
 * - 다시 읽기와 저장 사이의 짧은 틈은 막지 못한다 (서버 계약이 필요, 첫 배포 이후)
 */

/** 그날 일기 글. null = 안 쓴 날 */
type DiaryText = string | null;

interface DiaryCheck {
  /** 지금 화면의 글 */
  mine: string;
  /** 창을 열 때의 글. 물은 뒤 '내 글로 저장'·'새로 저장'·'그래도 지우기'면 방금 보여 준 글 */
  base: DiaryText;
  /** 읽은 뒤 보내기 직전에 부른다. false면 보내지 않는다 */
  beforeWrite?: () => boolean;
}

/** 묻는 까닭: 고쳤어요 / 지웠어요 / (없던 날인데) 썼어요 */
export type DiaryConflictReason = 'changed' | 'deleted' | 'written';

export interface DiaryConflict {
  type: 'ask';
  reason: DiaryConflictReason;
  /** 지금 저장된 일기 */
  saved: Diary | null;
}

/** 다시 읽지 못해 아무것도 보내지 않음 */
interface DiaryCheckFailed {
  type: 'checkFailed';
}

/** beforeWrite가 그만두게 함 */
interface DiaryCancelled {
  type: 'cancelled';
}

export type DiarySaveResult = { type: 'saved'; diary: Diary } | DiaryConflict | DiaryCheckFailed | DiaryCancelled;
export type DiaryDeleteResult = { type: 'deleted' } | DiaryConflict | DiaryCheckFailed | DiaryCancelled;

const isNotFound = (error: unknown) => isApiError(error) && error.status === 404;

/** 저장된 일기. 안 쓴 날은 null, 읽지 못하면 undefined */
const readSaved = async (date: LocalDate): Promise<Diary | null | undefined> => {
  try {
    return await diaryApi.get(date);
  } catch (error) {
    return isNotFound(error) ? null : undefined;
  }
};

const conflictReason = (base: DiaryText, saved: DiaryText): DiaryConflictReason => {
  if (saved === null) return 'deleted';
  return base === null ? 'written' : 'changed';
};

/** 저장. 저장된 글이 이미 내 글과 같으면 보내지 않고 저장된 것으로 본다. 저장 요청의 실패는 던진다 */
export const saveDiaryChecked = async (date: LocalDate, { mine, base, beforeWrite }: DiaryCheck): Promise<DiarySaveResult> => {
  const saved = await readSaved(date);
  if (saved === undefined) return { type: 'checkFailed' };
  if (saved?.content === mine) return { type: 'saved', diary: saved };
  const text = saved?.content ?? null;
  if (text !== base) return { type: 'ask', reason: conflictReason(base, text), saved };
  if (beforeWrite?.() === false) return { type: 'cancelled' };
  return { type: 'saved', diary: await diaryApi.put(date, mine) };
};

/** 삭제. 이미 지워졌으면 지운 것으로, 저장된 글이 지금 화면의 글과 같으면 이미 본 글로 본다. 삭제 요청의 실패는 던진다 */
export const deleteDiaryChecked = async (date: LocalDate, { mine, base, beforeWrite }: DiaryCheck): Promise<DiaryDeleteResult> => {
  const saved = await readSaved(date);
  if (saved === undefined) return { type: 'checkFailed' };
  if (saved === null) return { type: 'deleted' };
  if (saved.content !== base && saved.content !== mine) return { type: 'ask', reason: conflictReason(base, saved.content), saved };
  if (beforeWrite?.() === false) return { type: 'cancelled' };
  try {
    await diaryApi.remove(date);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  return { type: 'deleted' };
};
