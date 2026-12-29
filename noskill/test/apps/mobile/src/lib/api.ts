import * as SecureStore from './secureStore';
import type { SyncRequest, SyncResponse } from '@gym/core';
import { appConfig } from './config';

const REFRESH_KEY = 'gymlog.refreshToken';
const EMAIL_KEY = 'gymlog.email';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string | null };
}

type Listener = (signedIn: boolean) => void;

/**
 * Backend client. The refresh token lives in the OS keychain/keystore (expo-secure-store); the
 * short-lived access token only in memory. Refreshes are single-flight.
 */
export class ApiClient {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;
  private listeners = new Set<Listener>();
  email: string | null = null;

  constructor(readonly baseUrl: string = appConfig.apiUrl) {}

  async load(): Promise<void> {
    this.refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    this.email = await SecureStore.getItemAsync(EMAIL_KEY);
  }

  get signedIn(): boolean {
    return this.refreshToken !== null;
  }

  onChange(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private async setTokens(t: AuthTokens | null): Promise<void> {
    this.accessToken = t?.accessToken ?? null;
    this.refreshToken = t?.refreshToken ?? null;
    if (t) {
      await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
      this.email = t.user.email;
      if (t.user.email) await SecureStore.setItemAsync(EMAIL_KEY, t.user.email);
    } else {
      await SecureStore.deleteItemAsync(REFRESH_KEY);
      await SecureStore.deleteItemAsync(EMAIL_KEY);
      this.email = null;
    }
    this.listeners.forEach((l) => l(t !== null));
  }

  private async raw(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json', ...(init.headers as Record<string, string>) };
    if (init.body) headers['content-type'] = 'application/json';
    if (init.auth && this.accessToken) headers.authorization = `Bearer ${this.accessToken}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      return await fetch(this.baseUrl + path, { ...init, headers, signal: controller.signal });
    } catch {
      throw new ApiError(0, 'network_error');
    } finally {
      clearTimeout(timer);
    }
  }

  private async json<T>(res: Response): Promise<T> {
    if (res.status === 204) return undefined as T;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(res.status, body.error ?? 'error');
    return body as T;
  }

  private refresh(): Promise<boolean> {
    if (!this.refreshing) {
      this.refreshing = (async () => {
        if (!this.refreshToken) return false;
        const res = await this.raw('/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: this.refreshToken }) });
        if (res.status === 401) {
          // Session expired or revoked (NFR-22): signed out, local data is kept.
          await this.setTokens(null);
          return false;
        }
        await this.setTokens(await this.json<AuthTokens>(res));
        return true;
      })().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  /** Authenticated request; refreshes the access token once on 401. */
  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.refreshToken) throw new ApiError(401, 'signed_out');
    if (!this.accessToken && !(await this.refresh())) throw new ApiError(401, 'session_expired');
    let res = await this.raw(path, { ...init, auth: true });
    if (res.status === 401) {
      if (!(await this.refresh())) throw new ApiError(401, 'session_expired');
      res = await this.raw(path, { ...init, auth: true });
    }
    return this.json<T>(res);
  }

  async register(email: string, password: string, consent: boolean): Promise<void> {
    const res = await this.raw('/v1/auth/register', { method: 'POST', body: JSON.stringify({ email, password, consent }) });
    await this.setTokens(await this.json<AuthTokens>(res));
  }

  async login(email: string, password: string): Promise<void> {
    const res = await this.raw('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    await this.setTokens(await this.json<AuthTokens>(res));
  }

  async oauth(provider: 'apple' | 'google', idToken: string, opts: { nonce?: string; consent?: boolean } = {}): Promise<void> {
    const res = await this.raw('/v1/auth/oauth', { method: 'POST', body: JSON.stringify({ provider, idToken, ...opts }) });
    await this.setTokens(await this.json<AuthTokens>(res));
  }

  async forgotPassword(email: string): Promise<void> {
    await this.json(await this.raw('/v1/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) }));
  }

  async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
    await this.json(await this.raw('/v1/auth/password/reset', { method: 'POST', body: JSON.stringify({ email, code, newPassword }) }));
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.request('/v1/auth/password/change', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
  }

  async logout(): Promise<void> {
    try {
      await this.request('/v1/auth/logout', { method: 'POST' });
    } catch {
      // Signing out locally must work offline too.
    }
    await this.setTokens(null);
  }

  async deleteAccount(password?: string): Promise<void> {
    await this.request('/v1/me', { method: 'DELETE', body: JSON.stringify({ password }) });
    await this.setTokens(null);
  }

  exportData(): Promise<unknown> {
    return this.request('/v1/me/export');
  }

  sync(request: SyncRequest): Promise<SyncResponse> {
    return this.request('/v1/sync', { method: 'POST', body: JSON.stringify(request) });
  }
}
