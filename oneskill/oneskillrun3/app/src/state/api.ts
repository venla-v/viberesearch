/**
 * Backend client. The base URL comes from EXPO_PUBLIC_API_URL (see app/.env.example).
 * On an Android emulator use http://10.0.2.2:4000; on a phone use your computer's LAN IP.
 * In production this must be an https:// URL (NFR-17).
 */
import type { SyncRequest, SyncResponse } from '../core/sync';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, json.error ?? `HTTP ${res.status}`);
  return json as T;
}

export interface AuthResult {
  token: string;
  user: { id: string; email: string };
}

export const api = {
  register: (email: string, password: string) => request<AuthResult>('POST', '/api/auth/register', { email, password }),
  login: (email: string, password: string) => request<AuthResult>('POST', '/api/auth/login', { email, password }),
  logout: (token: string) => request('POST', '/api/auth/logout', {}, token),
  forgot: (email: string) => request('POST', '/api/auth/forgot', { email }),
  reset: (email: string, code: string, password: string) =>
    request<AuthResult>('POST', '/api/auth/reset', { email, code, password }),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<AuthResult>('POST', '/api/auth/change-password', { currentPassword, newPassword }, token),
  sync: (token: string, body: SyncRequest) => request<SyncResponse>('POST', '/api/sync', body, token),
  exportAccount: (token: string) => request<unknown>('GET', '/api/account/export', undefined, token),
  deleteAccount: (token: string, password: string) => request('DELETE', '/api/account', { password }, token),
};
