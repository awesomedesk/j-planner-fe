/**
 * 확인표 (US-44, D-171 · 08 13-9): 이 화면을 연 회원의 요청인지 서버가 대조하는 값
 * - `GET /me`에서 **처음 받은 값**을 이 창이 닫히거나 새로고침될 때까지 쓴다. 나중에 받은 값으로 바꾸지 않는다
 * - 이 파일의 메모리에만 둔다. store·브라우저 저장소·주소·로그에 넣지 않는다
 */
export const ACCOUNT_TICKET_HEADER = 'X-JP-Account-Ticket';

const SHAPE = /^[A-Za-z0-9_-]{64}$/;
let ticket: string | null = null;

/** 처음 받은 것만 둔다. 가진 것이 있으면 true (없으면 확인표를 모르는 서버) */
export function keepFirstAccountTicket(received: unknown): boolean {
  if (ticket === null && typeof received === 'string' && received.length === 64 && SHAPE.test(received)) ticket = received;
  return ticket !== null;
}

export const readAccountTicket = () => ticket;

/** 테스트에서 새 화면을 흉내 낼 때만 */
export const forgetAccountTicket = () => {
  ticket = null;
};
