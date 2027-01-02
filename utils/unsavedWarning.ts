import { forgetUnknownWrites, isRequestIntercepted } from './api/client';

/**
 * 저장하지 않은 글이 있을 때 창을 닫거나 새로고침하면 뜨는 **브라우저 기본 경고** (D-142, #502)
 * - 문구는 브라우저가 정한다. 입력 내용은 어디에도 보관하지 않는다
 * - 저장하지 않은 글이 있는 동안에만 듣는다 (늘 듣고 있으면 브라우저의 '뒤로 가기 캐시'가 꺼진다)
 */
let holds = 0;
let isLeaving = false;

const onBeforeUnload = (event: BeforeUnloadEvent) => {
  // 둘러보기(/demo)는 저장할 수 없는 예시라 경고하지 않는다
  if (isLeaving || isRequestIntercepted()) return;
  event.preventDefault();
  // 옛 브라우저는 이 값이 있어야 경고를 띄운다
  event.returnValue = true;
};

/** 경고를 켠다. 돌려준 함수를 부르면 끈다 (여러 곳에서 켜면 모두 꺼야 꺼진다) */
export function holdUnsavedWarning(): () => void {
  if (holds === 0) {
    window.addEventListener('beforeunload', onBeforeUnload);
    // 지금부터 쓰는 글과 상관없는, 전에 결과를 모르던 저장은 잊는다 (D-156, #542)
    forgetUnknownWrites();
  }
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds === 0) window.removeEventListener('beforeunload', onBeforeUnload);
  };
}

/** 저장하지 않은 글이 있는지: 일정(빠른 추가 포함)·Todo·D-Day·일기·메모 (D-142·159). 카테고리·내 계정 입력은 세지 않는다 */
export const hasUnsaved = () => holds > 0;

/** 경고 없이 '쓰던 것이 있다'고만 적어 둔다. 돌려준 함수를 부르면 지운다 (D-180) */
let drafts = 0;
export function keepDraft(): () => void {
  drafts += 1;
  return () => {
    drafts -= 1;
  };
}

/** 앱이 스스로 화면을 새로 열면 사라질 글이 있는지: hasUnsaved + 카테고리 이름·색. 내 계정 입력은 남기지 않는다 (D-159) */
export const hasAnyDraft = () => holds > 0 || drafts > 0;

/** 앱이 스스로 페이지를 옮길 때(로그아웃·탈퇴·세션 만료·구글 로그인)는 묻지 않는다. 뒤로 가기로 되살아나면 다시 묻는다 */
export function skipUnsavedWarning() {
  isLeaving = true;
  window.addEventListener('pageshow', () => (isLeaving = false), { once: true });
}
