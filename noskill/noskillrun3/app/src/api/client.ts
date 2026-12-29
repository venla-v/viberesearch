// Backend API client. The base URL comes from EXPO_PUBLIC_API_URL (see
// app/.env.example); in production it must be an https:// URL (NFR-17).

import type { RecordChange } from '../core/data';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Thrown when the server cannot be reached (offline, DNS, timeout). */
export class NetworkError extends Error {
  constructor(message = 'network') {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    const code = (json as { error?: string } | null)?.error ?? 'unknown';
    throw new ApiError(res.status, code);
  }
  return json as T;
}

export interface SessionResponse {
  token: string;
  user: { id: string; email: string };
}

export interface SyncResponse {
  changes: RecordChange[];
  cursor: number;
  hasMore: boolean;
  rejected: { type: string; id: string }[];
}

export const api = {
  config: () => request<{ mockOAuth: boolean; providers: string[] }>('GET', '/api/config', undefined, undefined, 5000),
  register: (email: string, password: string) =>
    request<SessionResponse>('POST', '/api/auth/register', { email, password }),
  login: (email: string, password: string) => request<SessionResponse>('POST', '/api/auth/login', { email, password }),
  oauth: (provider: 'apple' | 'google', idToken: string) =>
    request<SessionResponse>('POST', '/api/auth/oauth', { provider, idToken }),
  forgotPassword: (email: string) => request<{ ok: true }>('POST', '/api/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) =>
    request<{ ok: true }>('POST', '/api/auth/reset-password', { token, password }),
  logout: (token: string) => request<{ ok: true }>('POST', '/api/auth/logout', {}, token),
  deleteAccount: (token: string) => request<{ ok: true }>('DELETE', '/api/me', undefined, token),
  sync: (token: string, since: number, changes: RecordChange[]) =>
    request<SyncResponse>('POST', '/api/sync', { since, changes }, token, 60000),
};

export function errorCode(e: unknown): string {
  if (e instanceof NetworkError) return 'network';
  if (e instanceof ApiError) return e.code;
  return 'unknown';
}
