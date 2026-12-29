import type { Change, ServerResponse } from '../core/sync';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || 'unknown');
  return data as T;
}

export interface AuthResponse {
  token: string;
  user: { id: string; email: string; provider: string };
}

export const api = {
  providers: () => request<{ password: boolean; mock: boolean }>('GET', '/auth/providers'),
  register: (email: string, password: string) => request<AuthResponse>('POST', '/auth/register', { email, password }),
  login: (email: string, password: string) => request<AuthResponse>('POST', '/auth/login', { email, password }),
  mockProvider: (provider: 'google' | 'apple', email: string) => request<AuthResponse>('POST', '/auth/oauth/mock', { provider, email }),
  forgotPassword: (email: string) => request<{ ok: true }>('POST', '/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => request<{ ok: true }>('POST', '/auth/reset-password', { token, password }),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('POST', '/auth/change-password', { currentPassword, newPassword }, token),
  logout: (token: string) => request<{ ok: true }>('POST', '/auth/logout', {}, token),
  sync: (token: string, cursor: number, changes: Change[]) => request<ServerResponse & { conflicts: number }>('POST', '/sync', { cursor, changes }, token),
  exportAccount: (token: string) => request<unknown>('GET', '/account/export', undefined, token),
  deleteAccount: (token: string) => request<{ ok: true }>('DELETE', '/account', undefined, token),
};
