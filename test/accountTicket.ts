/** 테스트용 확인표 (08 13-9): 글자 64개. 실제 값이 아니다 */
export const fakeTicket = (letter: string) => letter.repeat(64);
export const TEST_TICKET = fakeTicket('T');
export const TICKET_HEADER = 'x-jp-account-ticket';
