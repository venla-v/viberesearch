/**
 * Backend API client. The base URL comes from EXPO_PUBLIC_API_URL (see .env.example).
 * In production this must be an https:// URL (NFR-17).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Thrown when the server cannot be reached (offline, server down). */
export class NetworkError extends Error {}

export async function api<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
  token?: string | null,
  timeoutMs = 15000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : 'Network error');
  } finally {
    clearTimeout(timer);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // Empty or non-JSON body.
  }
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string } | null)?.error ?? `Request failed (${res.status})`);
  return json as T;
}

export interface AuthResponse {
  token: string;
  user: { id: string; email: string; provider: string; createdAt: number };
}
