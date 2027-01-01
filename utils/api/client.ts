import { envConfig, logger } from '@env/config';
import type {
  ApiErrorCode,
  ClientErrorCode,
  FieldErrorDetail,
  ProblemDetail,
  QueryParams,
} from './types';
import { CSRF_HEADER, readCsrfToken } from './csrf';

/** 모든 API 주소 앞에 붙는 경로 (08-api-design.md 2-1절) */
export const API_PREFIX = '/api/v1';

interface ApiClientConfig {
  baseURL: string;
  timeout?: number;
  headers?: Record<string, string>;
}

/**
 * API 오류
 *
 * - 서버가 Problem Details로 답하면: status·code·errors·problem이 서버 값
 * - 응답을 못 받으면: status 0, code TIMEOUT / NETWORK_ERROR
 * - Problem Details가 아닌 오류 응답(프록시 오류 HTML 등): code UNKNOWN_ERROR
 *
 * message = 화면에 보여줄 한국어 (서버 detail 또는 기본 문구)
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | ClientErrorCode;
  readonly errors: FieldErrorDetail[];
  readonly problem?: ProblemDetail;
  /** 429일 때 다시 시도할 수 있기까지 남은 초 (Retry-After 헤더, US-34) */
  readonly retryAfterSeconds?: number;
  /** Retry-After가 날짜일 때 그 시각 (ms). 점검이 끝나는 시각 (D-142) */
  readonly retryAt?: number;

  constructor(params: {
    message: string;
    status: number;
    code: ApiErrorCode | ClientErrorCode;
    errors?: FieldErrorDetail[];
    problem?: ProblemDetail;
    retryAfterSeconds?: number;
    retryAt?: number;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.errors = params.errors ?? [];
    this.problem = params.problem;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.retryAt = params.retryAt;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

function isProblemDetail(body: unknown): body is ProblemDetail {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as ProblemDetail).status === 'number' &&
    typeof (body as ProblemDetail).code === 'string'
  );
}

function buildQuery(params?: QueryParams): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) {
      if (v === null || v === undefined) continue;
      search.append(key, String(v));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * 로그인이 끝났을 때(401) 할 일 (US-34, D-072). 앱의 로그인 담당이 등록한다.
 * - 돌려준 값이 true면: 다시 로그인했으니 **같은 요청을 한 번 더** 보낸다 (새 CSRF로)
 * - false면: 401 오류를 그대로 던진다
 * wasUnknown: 이 요청 전에 같은 곳에 보낸 쓰기의 결과를 모르고 있었는지 (D-160)
 * 로그인 API(`/auth/...`)와 로그인 확인(`GET /me`)의 401은 알리지 않는다 (그 자리에서 처리).
 */
export type UnauthenticatedHandler = (request: { method: HttpMethod; path: string; wasUnknown: boolean }) => Promise<boolean>;

let unauthenticatedHandler: UnauthenticatedHandler | null = null;

/**
 * 요청 가로채기 — 설치돼 있으면 서버에 보내지 않고 이 함수가 답한다 (둘러보기 /demo, US-40).
 * 값을 돌려주면 응답 본문, 던지면 그 오류.
 */
export type RequestInterceptor = (request: { method: HttpMethod; path: string; params?: QueryParams; body?: unknown }) => Promise<unknown>;

let requestInterceptor: RequestInterceptor | null = null;

export function setRequestInterceptor(interceptor: RequestInterceptor | null) {
  requestInterceptor = interceptor;
}

/** 가로채기가 설치돼 있는지 (바꾸는 요청을 미리 막을 때) */
export const isRequestIntercepted = () => requestInterceptor !== null;

export function setUnauthenticatedHandler(handler: UnauthenticatedHandler | null) {
  unauthenticatedHandler = handler;
}

/**
 * 요청 잠그기 — 로그인이 끝나 화면을 가린 동안 (US-34, D-156·158, #542)
 * - 새 쓰기(가려진 화면의 자동 저장 등)는 보내지 않고 로그인 오류로 끝낸다. 나중에 저절로 보내지도 않는다
 * - 조회는 풀릴 때까지 기다렸다가 보낸다
 * - 로그인 API와 `GET /me`는 그대로 (다시 로그인하는 데 쓴다)
 */
let hold: { released: Promise<void>; release: () => void } | null = null;
/** 잠금이 풀린 횟수. 다시 로그인하기 전에 보낸 요청이 늦게 401로 왔는지 본다 */
let releaseCount = 0;

export function holdRequests() {
  if (hold) return;
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  hold = { released, release };
}

export function releaseRequests() {
  if (!hold) return;
  const { release } = hold;
  hold = null;
  releaseCount += 1;
  release();
}

/** 잠금이 풀리기를 기다린다 (잠겨 있지 않으면 바로) */
export const whenReleased = () => hold?.released ?? Promise.resolve();

const notSignedIn = () => new ApiError({ message: '로그인이 필요해요.', status: 401, code: 'UNAUTHENTICATED' });

/**
 * 서버가 처리했는지 모르는 쓰기 (응답 없음·502·504). 같은 곳에서 확실한 답을 받으면 지운다 (D-156).
 * 401·403은 이번 요청이 들어가지 못했다는 뜻일 뿐 앞선 쓰기가 처리됐는지는 알려 주지 않으므로 지우지 않는다 (D-161)
 */
const unknownWrites = new Set<string>();
export const hasUnknownWrite = () => unknownWrites.size > 0;
export const forgetUnknownWrites = () => unknownWrites.clear();

/** 받은 응답과 다 읽은 본문 */
interface Reply {
  response: Response;
  text: string;
}

const isAuthCheck = (method: HttpMethod, path: string) => path.startsWith('/auth/') || (method === 'GET' && path === '/me');

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

/** Retry-After의 날짜 형식 (`Mon, 04 Jan 2027 21:00:00 GMT`)만 읽는다. 초 단위는 위 parseRetryAfter */
function parseRetryAt(value: string | null): number | undefined {
  if (!value || !/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value)) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

/**
 * HTTP 클라이언트 (fetch 래퍼)
 *
 * - 성공: 응답 JSON을 그대로 T로 돌려준다. 204(본문 없음)는 undefined.
 * - 실패: ApiError를 던진다.
 *
 * @example
 * const todos = await apiClient.get<Todo[]>('/todos', { date: '2026-09-24' });
 * const todo  = await apiClient.patch<Todo>(`/todos/${id}`, { completed: true });
 * await apiClient.delete(`/todos/${id}`);
 */
export class ApiClient {
  private baseURL: string;
  private timeout: number;
  private defaultHeaders: Record<string, string>;

  /** 진행 중인 GET /auth/csrf (동시에 여러 번 받지 않게) */
  private csrfRequest: Promise<void> | null = null;

  constructor(config: ApiClientConfig) {
    this.baseURL = config.baseURL;
    this.timeout = config.timeout ?? 10000;
    this.defaultHeaders = {
      Accept: 'application/json, application/problem+json',
      ...config.headers,
    };
  }

  /**
   * CSRF 쿠키를 새로 받는다 (`GET /auth/csrf`, 204). 앱을 열 때 한 번, 쿠키가 없거나 틀렸을 때 다시.
   * 동시에 불러도 요청은 한 번만 나간다.
   */
  fetchCsrfToken(): Promise<void> {
    if (requestInterceptor) return Promise.resolve(); // 둘러보기: 서버에 가지 않음
    if (!this.csrfRequest) {
      this.csrfRequest = this.send('GET', '/auth/csrf', {})
        .then((reply) => {
          if (!reply.response.ok) throw this.toApiError(reply);
        })
        .finally(() => {
          this.csrfRequest = null;
        });
    }
    return this.csrfRequest;
  }

  private async request<T>(
    method: HttpMethod,
    path: string,
    options: { params?: QueryParams; body?: unknown } = {}
  ): Promise<T> {
    if (requestInterceptor) return (await requestInterceptor({ method, path, ...options })) as T;
    const isChecked = !isAuthCheck(method, path);
    const sentAt = releaseCount;
    const send = async () => {
      if (!isChecked) return this.send(method, path, options);
      while (hold) {
        if (method !== 'GET') throw notSignedIn();
        await hold.released;
      }
      return method === 'GET' ? this.send(method, path, options) : this.sendWrite(method, path, options);
    };
    let reply = await send();

    // CSRF 토큰이 틀렸으면 새로 받아 한 번만 다시 (08 13-2)
    if (reply.response.status === 403) {
      const error = this.toApiError(reply);
      if (error.code !== 'CSRF_INVALID') throw error;
      await this.fetchCsrfToken();
      reply = await send();
    }

    // 로그인이 끝났으면 로그인 담당에게 묻고, 다시 로그인했으면 같은 요청을 한 번만 다시 (D-072)
    if (reply.response.status === 401 && unauthenticatedHandler && isChecked) {
      const error = this.toApiError(reply);
      // 그사이 이미 다시 로그인했으면 묻지 않는다. 조회만 다시 보내고, 쓰기는 저절로 다시 보내지 않는다 (#542)
      const isLate = !hold && releaseCount !== sentAt;
      const retry = isLate ? method === 'GET' : await unauthenticatedHandler({ method, path, wasUnknown: unknownWrites.has(`${method} ${path}`) });
      if (!retry) throw error;
      reply = await send();
    }

    if (!reply.response.ok) {
      throw this.toApiError(reply);
    }
    return (reply.text ? JSON.parse(reply.text) : undefined) as T;
  }

  /** 쓰기 한 번 + 결과를 모르는 쓰기 기억 */
  private async sendWrite(method: HttpMethod, path: string, options: { params?: QueryParams; body?: unknown }): Promise<Reply> {
    const key = `${method} ${path}`;
    try {
      const reply = await this.send(method, path, options);
      const { status } = reply.response;
      if (status === 502 || status === 504) unknownWrites.add(key);
      else if (status !== 401 && status !== 403) unknownWrites.delete(key);
      return reply;
    } catch (error) {
      unknownWrites.add(key);
      throw error;
    }
  }

  /** 요청 한 번 (바꾸는 요청이면 CSRF 헤더를 붙인다. 쿠키가 없으면 먼저 받는다). 제한 시간은 본문을 다 읽을 때까지 (#516) */
  private async send(method: HttpMethod, path: string, options: { params?: QueryParams; body?: unknown }): Promise<Reply> {
    const url = `${this.baseURL}${API_PREFIX}${path}${buildQuery(options.params)}`;
    const hasBody = options.body !== undefined;

    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    };
    if (method !== 'GET') {
      let token = readCsrfToken();
      if (!token) {
        await this.fetchCsrfToken();
        token = readCsrfToken();
      }
      if (token) headers[CSRF_HEADER] = token;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: hasBody ? JSON.stringify(options.body) : undefined,
        credentials: 'same-origin',
        signal: controller.signal,
      });
      const text = await response.text().catch((error: unknown) => {
        // 오류 응답의 본문만 끊겼으면 받은 상태 코드로 알린다
        if (response.ok || controller.signal.aborted) throw error;
        return '';
      });
      return { response, text };
    } catch {
      if (controller.signal.aborted) {
        throw new ApiError({ message: '응답이 늦어 요청을 멈췄어요. 다시 시도하세요.', status: 0, code: 'TIMEOUT' });
      }
      throw new ApiError({ message: '서버에 연결할 수 없어요. 잠시 후 다시 시도하세요.', status: 0, code: 'NETWORK_ERROR' });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private toApiError({ response, text }: Reply): ApiError {
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }

    if (isProblemDetail(body)) {
      logger.warn('API error', { status: body.status, code: body.code, instance: body.instance });
      return new ApiError({
        message: body.detail ?? body.title,
        status: body.status,
        code: body.code,
        errors: body.errors ?? [],
        problem: body,
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
        retryAt: parseRetryAt(response.headers.get('Retry-After')),
      });
    }

    logger.error('API error (not Problem Details)', { status: response.status, url: response.url });
    return new ApiError({
      message: '요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.',
      status: response.status,
      code: 'UNKNOWN_ERROR',
    });
  }

  get<T>(path: string, params?: QueryParams): Promise<T> {
    return this.request<T>('GET', path, { params });
  }

  post<T, D = unknown>(path: string, body?: D): Promise<T> {
    return this.request<T>('POST', path, { body });
  }

  put<T, D = unknown>(path: string, body?: D): Promise<T> {
    return this.request<T>('PUT', path, { body });
  }

  /** JSON Merge Patch: 보낸 필드만 바뀌고, null을 보내면 값을 지운다 (08-api-design.md 2-4절) */
  patch<T, D = unknown>(path: string, body: D): Promise<T> {
    return this.request<T>('PATCH', path, { body });
  }

  delete(path: string): Promise<void> {
    return this.request<void>('DELETE', path);
  }
}

const apiClient = new ApiClient({
  baseURL: envConfig.apiBaseUrl,
  timeout: 10000,
});

logger.info('API Client initialized', {
  baseURL: `${envConfig.apiBaseUrl}${API_PREFIX}`,
  environment: envConfig.appEnv,
});

export default apiClient;
