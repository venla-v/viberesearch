import type { Change, ServerRecord } from '@/core/data';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export interface User {
  id: string;
  email: string;
  provider: 'password' | 'google' | 'apple';
  hasPassword: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** status 0 = the server could not be reached (offline). */
async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, 'offline');
  } finally {
    clearTimeout(timer);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error || `Request failed (${res.status})`);
  return json as T;
}

type Auth = { token: string; user: User };

export const api = {
  health: () => request<{ ok: boolean; mockOAuth: boolean }>('GET', '/health'),
  register: (email: string, password: string) => request<Auth>('POST', '/auth/register', { email, password }),
  login: (email: string, password: string) => request<Auth>('POST', '/auth/login', { email, password }),
  oauth: (provider: 'google' | 'apple', idToken: string) => request<Auth>('POST', '/auth/oauth', { provider, idToken }),
  logout: (token: string) => request('POST', '/auth/logout', {}, token),
  forgot: (email: string) => request('POST', '/auth/forgot', { email }),
  reset: (token: string, password: string) => request('POST', '/auth/reset', { token, password }),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<{ token: string }>('POST', '/auth/change-password', { currentPassword, newPassword }, token),
  me: (token: string) => request<{ user: User }>('GET', '/me', undefined, token),
  deleteAccount: (token: string, password: string) => request('DELETE', '/me', { password }, token),
  exportData: (token: string) => request<unknown>('GET', '/export', undefined, token),
  sync: (token: string, since: number, changes: Omit<Change, 'v'>[]) =>
    request<{ rev: number; changes: ServerRecord[]; conflicts: unknown[] }>('POST', '/sync', { since, changes }, token),
};
