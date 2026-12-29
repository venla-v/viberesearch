import type { WireRecord } from '../core/sync';

/**
 * Backend API client. The URL comes from EXPO_PUBLIC_API_URL (see .env.example);
 * it defaults to the local development server.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Thrown when the server cannot be reached (offline). */
export class NetworkError extends Error {}

async function request<T>(method: string, path: string, body?: unknown, token?: string, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError('Cannot reach the server. Check your connection.');
  } finally {
    clearTimeout(timer);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return json as T;
}

export interface ApiUser {
  id: string;
  email: string;
  createdAt: number;
  hasPassword: boolean;
  providers: string[];
}

interface AuthResponse {
  token: string;
  user: ApiUser;
}

export const api = {
  register: (email: string, password: string) => request<AuthResponse>('POST', '/auth/register', { email, password }),
  login: (email: string, password: string) => request<AuthResponse>('POST', '/auth/login', { email, password }),
  oauth: (provider: 'google' | 'apple', email: string) =>
    request<AuthResponse>('POST', `/auth/oauth/${provider}`, { email }),
  logout: (token: string) => request<{ ok: true }>('POST', '/auth/logout', {}, token),
  forgotPassword: (email: string) => request<{ ok: true }>('POST', '/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) =>
    request<{ ok: true }>('POST', '/auth/reset-password', { token, password }),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('POST', '/auth/change-password', { currentPassword, newPassword }, token),
  me: (token: string) => request<{ user: ApiUser }>('GET', '/me', undefined, token),
  sync: (token: string, since: number, changes: WireRecord[]) =>
    request<{ cursor: number; records: WireRecord[]; conflicts: number }>('POST', '/sync', { since, changes }, token, 60000),
  exportAccount: (token: string) => request<unknown>('GET', '/account/export', undefined, token),
  deleteAccount: (token: string) => request<{ ok: true }>('DELETE', '/account', { confirm: 'DELETE' }, token),
};
