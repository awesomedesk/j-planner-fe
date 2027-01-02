import type {
  EmailRequest,
  GoogleSignupInfo,
  GoogleSignupRequest,
  LoginRequest,
  LoginResult,
  Me,
  MeWithTicket,
  PasswordResetRequest,
  SignupRequest,
  TokenRequest,
} from '@/types/api';

import { announceLoginChange } from '@utils/auth/loginChange';

import { keepFirstAccountTicket } from '../accountTicket';
import apiClient from '../client';

/** 내 정보와 확인표를 나눈다. 확인표는 처음 받은 것만 두고 여기서 밖으로 내보내지 않는다 (08 13-9) */
const readMe = async () => {
  const { accountTicket, ...me } = await apiClient.get<MeWithTicket>('/me');
  return { me: me as Me, accountTicket };
};

/** 이 브라우저의 로그인이 바뀌는 요청: 성공하면 다른 탭에 알린다 (D-180) */
export const changesLogin = async <T>(request: Promise<T>): Promise<T> => {
  const result = await request;
  announceLoginChange();
  return result;
};

/** 로그인·로그아웃·내 정보 (US-34), 가입·인증 (US-33), 비밀번호 찾기·재설정 (US-35), 구글 가입 확인 (US-36) — 08 13-3·13-4 */
export const authApi = {
  /** CSRF 쿠키 받기 (`GET /auth/csrf` 204). 앱을 열 때 */
  csrf: () => apiClient.fetchCsrfToken(),
  /** 앱을 열 때: 내 정보 + 처음 확인표를 둔다. 서버가 확인표를 주지 않으면 canCheckAccount false (D-158) */
  openSession: async () => {
    const { me, accountTicket } = await readMe();
    return { me, canCheckAccount: keepFirstAccountTicket(accountTicket) };
  },
  /** 내 정보 다시 받기 (확인표는 처음 것 그대로). 로그인 안 했으면 401 */
  me: async () => (await readMe()).me,
  /** 이 화면을 연 회원이 지금 로그인한 회원인지. 다시 로그인한 뒤와 탭으로 돌아왔을 때만 묻는다 */
  checkAccount: () => apiClient.checkAccount(),
  /** 로그인 → 내 정보 + restored(휴면 복원, US-38) + 세션 쿠키. 실패 401 / 정지 403 / 늦추기 429(Retry-After) */
  login: (body: LoginRequest) => changesLogin(apiClient.post<LoginResult, LoginRequest>('/auth/login', body)),
  /** 이 기기 로그아웃 (204) */
  logout: () => changesLogin(apiClient.post<void>('/auth/logout')),
  /** 이 기기 빼고 모두 로그아웃 (204). '모든 기기 로그아웃' = 이것 + logout */
  logoutOtherDevices: () => apiClient.delete('/me/sessions'),

  /** 가입 → 202 임시 가입 + 인증 메일. 400 VALIDATION_FAILED·PASSWORD_REJECTED / 409 EMAIL_ALREADY_REGISTERED(loginMethods) / 429 */
  signup: (body: SignupRequest) => apiClient.post<void, SignupRequest>('/auth/signup', body),
  /** 인증 메일 다시 보내기 → 늘 202 (60초 안이면 메일만 안 감) */
  resendSignupMail: (body: EmailRequest) => apiClient.post<void, EmailRequest>('/auth/signup/resend', body),
  /** 메일 링크의 토큰으로 인증 → 201(로그인 안 됨) / 400 TOKEN_INVALID / 429 */
  verifySignup: (body: TokenRequest) => apiClient.post<void, TokenRequest>('/auth/signup/verify', body),
  /** 비밀번호 찾기 → 늘 202 (가입 여부를 드러내지 않음) */
  forgotPassword: (body: EmailRequest) => apiClient.post<void, EmailRequest>('/auth/password/forgot', body),
  /** 새 비밀번호 → 204(모든 기기 로그아웃, 로그인 안 됨) / 400 TOKEN_INVALID·PASSWORD_REJECTED(newPassword) / 429 */
  resetPassword: (body: PasswordResetRequest) => changesLogin(apiClient.post<void, PasswordResetRequest>('/auth/password/reset', body)),

  /** 구글 가입 대기 정보 (D-083) → 200 {email, name, next?} / 400 GOOGLE_SIGNUP_EXPIRED */
  googleSignupInfo: () => apiClient.get<GoogleSignupInfo>('/auth/google/signup'),
  /** 구글 가입 확인 → 201 내 정보 + 로그인 / 400 GOOGLE_SIGNUP_EXPIRED·VALIDATION_FAILED / 409 EMAIL_ALREADY_REGISTERED(loginMethods) */
  completeGoogleSignup: (body: GoogleSignupRequest) => changesLogin(apiClient.post<Me, GoogleSignupRequest>('/auth/google/signup', body)),
};
