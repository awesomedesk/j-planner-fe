/**
 * 같은 브라우저의 다른 탭에 '로그인이 바뀜'만 알린다 (US-44, D-180, #539)
 * - 로그인·로그아웃·탈퇴처럼 이 브라우저의 로그인이 바뀌는 일이 **성공한 뒤** 부른다
 * - 누구인지는 보내지 않는다(회원 정보·이메일·확인표 없음). 받은 탭이 전용 확인으로 직접 묻는다
 * - 이 기능이 없는 브라우저에서는 아무 일도 하지 않는다. 탭으로 돌아왔을 때의 확인은 그대로다
 */
const CHANNEL = 'jp:login';
const MESSAGE = 'changed';

/** 듣고 있는 채널. 알릴 때도 이것으로 보내야 자기 알림을 자기가 받지 않는다 */
let listening: BroadcastChannel | null = null;

const openChannel = () => {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
};

export function announceLoginChange() {
  forgetGoogleLogin();
  const channel = listening ?? openChannel();
  try {
    channel?.postMessage(MESSAGE);
  } catch {
    // 못 알려도 로그인·로그아웃은 그대로 끝낸다
  }
  if (channel !== listening) channel?.close();
}

/** 다른 탭의 알림을 듣는다. 돌려준 함수를 부르면 그만 듣는다 */
export function onLoginChange(listener: () => void): () => void {
  const channel = openChannel();
  if (!channel) return () => undefined;
  channel.addEventListener('message', (event: MessageEvent) => {
    if (event.data === MESSAGE) listener();
  });
  listening = channel;
  return () => {
    if (listening === channel) listening = null;
    channel.close();
  };
}

/**
 * 구글 로그인은 페이지를 떠났다가 서버가 달력으로 돌려보내서 '성공한 때'를 볼 수 없다.
 * 떠날 때 이 탭에 표시만 해 두고(값은 '1'), 로그인한 화면이 열리면 한 번 알린다.
 */
const GOOGLE_KEY = 'jp.login.google';

export function markGoogleLogin() {
  try {
    window.sessionStorage.setItem(GOOGLE_KEY, '1');
  } catch {
    // 못 쓰면 알리지 않을 뿐
  }
}

export function forgetGoogleLogin() {
  try {
    window.sessionStorage.removeItem(GOOGLE_KEY);
  } catch {
    // 못 지우면 한 번 더 알릴 뿐
  }
}

/** 로그인한 화면을 열었을 때 */
export function announceGoogleLogin() {
  try {
    if (window.sessionStorage.getItem(GOOGLE_KEY) === null) return;
  } catch {
    return;
  }
  announceLoginChange();
}
