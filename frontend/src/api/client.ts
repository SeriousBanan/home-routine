import type { AuthPayload, RefreshResponse, User } from './types';

/** Error thrown for any non-2xx API response; `detail` carries the server message. */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail.length > 0 ? detail : `HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

// The access token lives only in memory, per the security contract.
let accessToken: string | null = null;
let currentUser: User | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setCurrentUser(user: User | null): void {
  currentUser = user;
}

export function getCurrentUser(): User | null {
  return currentUser;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/** Clears in-memory auth state (used on refresh failure / logout). */
export function clearSession(): void {
  accessToken = null;
  currentUser = null;
}

/** POST /api/auth/refresh against the httpOnly cookie; returns true on success. */
export async function tryRefresh(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!res.ok) return false;
    const data = await res.json() as Partial<RefreshResponse>;
    if (typeof data.access_token !== 'string' || data.access_token.length === 0) return false;
    accessToken = data.access_token;
    return true;
  } catch {
    return false;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Public endpoints never trigger the refresh/redirect flow on 401. */
  isPublic?: boolean;
}

/**
 * Low-level request: injects the Bearer token, and when a protected call
 * returns 401, tries the refresh cookie once and retries the original request.
 */
export async function apiRequest(path: string, opts: RequestOptions = {}): Promise<Response> {
  const run = (): Promise<Response> =>
    fetch(`/api${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken !== null ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });

  let res = await run();
  if (res.status === 401 && !opts.isPublic && path !== '/auth/refresh') {
    if (await tryRefresh()) {
      res = await run();
    }
    if (res.status === 401) {
      clearSession();
      unauthorizedHandler?.();
      throw new ApiError(401, 'Session expired');
    }
  }
  return res;
}

export async function extractDetail(res: Response): Promise<string> {
  try {
    const data = await res.json() as { detail?: unknown };
    if (typeof data.detail === 'string' && data.detail.length > 0) return data.detail;
  } catch {
    // non-JSON error body — fall through to the generic message
  }
  return `HTTP ${res.status}`;
}

export async function apiFetch<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await apiRequest(path, opts);
  if (!res.ok) {
    throw new ApiError(res.status, await extractDetail(res));
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function login(email: string, password: string): Promise<AuthPayload> {
  return apiFetch<AuthPayload>('/auth/login', { method: 'POST', body: { email, password }, isPublic: true });
}

export async function register(
  email: string,
  password: string,
  displayName: string,
  inviteToken: string | null,
): Promise<AuthPayload> {
  return apiFetch<AuthPayload>('/auth/register', {
    method: 'POST',
    body: { email, password, display_name: displayName, invite_token: inviteToken },
    isPublic: true,
  });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/auth/logout', { method: 'POST' });
  } catch {
    // The refresh cookie is cleared server-side; failing here is fine.
  }
  clearSession();
}

export async function fetchMe(): Promise<User> {
  return apiFetch<User>('/auth/me');
}
