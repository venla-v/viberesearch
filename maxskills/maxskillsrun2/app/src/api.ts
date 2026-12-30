import { Changes } from './core/sync';

// shortcut: dev default is plain http on localhost; production must set an https URL (NFR-17).
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

async function call<T>(path: string, body?: unknown, token?: string, method = 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline', 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? 'server_error', res.status);
  return json as T;
}

type Auth = { email: string; token: string };
export const api = {
  register: (email: string, password: string) => call<Auth>('/auth/register', { email, password }),
  login: (email: string, password: string) => call<Auth>('/auth/login', { email, password }),
  logout: (token: string) => call('/auth/logout', {}, token),
  forgot: (email: string) => call('/auth/forgot', { email }),
  reset: (token: string, password: string) => call('/auth/reset', { token, password }),
  deleteAccount: (token: string) => call('/account', undefined, token, 'DELETE'),
  sync: (token: string, cursor: number, changes: Changes) =>
    call<{ cursor: number; changes: Changes }>('/sync', { cursor, changes }, token),
};
