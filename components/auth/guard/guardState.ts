/**
 * 로그인 만료 보호 화면의 상태와 문구 (US-34, D-156·157·159, 규칙 v1.13)
 * - login: 로그인 끝남 · held: 취소함 · other: 다른 계정으로 로그인함 · leave/confirm: 버리기 확인(나가기/이 계정으로 열기)
 */
export type GuardCard = 'login' | 'held' | 'other' | 'leave' | 'confirm';

/** 끊긴 요청: 조회 · 저장이 401로 명확히 거절됨 · 저장 결과를 모름(응답 없음) */
export type GuardRequest = 'view' | 'save' | 'unknown';

export interface Guard {
  card: GuardCard;
  request: GuardRequest;
  /** 취소해서 기다리던 저장이 실패로 끝남 → 다시 로그인해도 저절로 보내지 않는다 */
  isCancelled: boolean;
  /** 지금 로그인된 것이 원래 계정이 아님 */
  isSwitched: boolean;
  /** 원래 계정으로 다시 로그인하려다 또 다른 계정으로 로그인함 */
  isWrongAgain: boolean;
  /** 버리면 사라질 글이 있음. 없으면 체크처럼 바로 저장하는 변경만 거절된 것 (D-160) */
  hasDraft: boolean;
}

/** 진행 중인 로그인 (한 번에 하나). cancelled = 취소했지만 아직 응답을 기다림 */
export type SigningIn = 'running' | 'cancelled' | null;

export const GUARD_TEXT = {
  google: '구글로 계속하기',
  cancel: '취소',
  relogin: '다시 로그인',
  leave: '저장하지 않고 나가기',
  toLogin: '로그인 화면으로',
  reloginOriginal: '원래 계정으로 다시 로그인',
  openThis: '이 계정으로 열기',
  discardAndLeave: '버리고 나가기',
  discardAndOpen: '버리고 열기',
  finishing: '앞서 보낸 로그인을 마치는 중이에요. 잠시만 기다려 주세요.',
  wrongAgain: '처음 쓰던 계정이 아니에요. 원래 계정으로 로그인해 주세요.',
} as const;

const UNKNOWN = '저장 여부를 확인하지 못했어요.';

/** 쓰던 글 없이 변경만 거절됐을 때. 취소했으면 다시 해야 하고, 앞선 결과를 모르면 먼저 확인해야 한다 (D-160·161) */
const changeAdvice = (request: GuardRequest) =>
  request === 'unknown' ? '다시 로그인한 뒤 바뀌었는지 확인해 주세요.' : '다시 로그인한 뒤 원하는 항목을 다시 변경해 주세요.';

const loginDescription = ({ request, isCancelled, hasDraft }: Guard) => {
  const state = request === 'unknown' ? UNKNOWN : '로그인이 끝났어요.';
  if (!hasDraft && (isCancelled || request === 'unknown')) return `${state} ${changeAdvice(request)}`;
  return `${state} 같은 계정으로 다시 로그인하면 ${
    request === 'save' && !isCancelled ? '이어서 저장해요.' : '쓰던 내용을 이어서 쓸 수 있어요.'
  }`;
};

const HELD_STATE: Record<GuardRequest, string> = {
  view: '저장이 끝나지 않은 내용이 있어요.',
  save: '저장하지 않았어요.',
  unknown: UNKNOWN,
};

export const guardTitle = ({ card, isSwitched, hasDraft, request }: Guard) => {
  if (card === 'login') return isSwitched ? GUARD_TEXT.reloginOriginal : '계속하려면 다시 로그인해 주세요';
  if (card === 'held' && !hasDraft) return request === 'unknown' ? '저장 여부를 확인하지 못했어요' : '변경을 저장하지 않았어요';
  if (card === 'held') return '작성하던 내용은 이 창에 남아 있어요';
  if (card === 'other') return '로그인한 계정이 바뀌었어요';
  return '쓰던 내용을 버릴까요?';
};

export const guardDescription = (guard: Guard) => {
  if (guard.card === 'login') return guard.isSwitched ? '이 기기의 다른 탭도 로그인한 계정으로 함께 바뀌어요.' : loginDescription(guard);
  if (guard.card === 'held' && !guard.hasDraft) return changeAdvice(guard.request);
  if (guard.card === 'held')
    return `${HELD_STATE[guard.request]} 같은 계정으로 다시 로그인하면 이어서 쓸 수 있어요. 새로고침하거나 창을 닫으면 사라질 수 있어요.`;
  if (guard.card === 'other')
    return guard.hasDraft
      ? '쓰던 내용은 이 계정에 저장되지 않아요. 이어서 쓰려면 원래 계정으로 다시 로그인해 주세요.'
      : '이전 화면의 내용은 가렸어요. 어느 계정으로 계속할지 골라 주세요.';
  return `${guard.card === 'leave' ? '나가면' : '이 계정으로 열면'} 저장하지 않은 내용이 사라져요. 되돌릴 수 없어요.`;
};
