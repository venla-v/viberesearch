// Optional account + background sync with the backend (FR-31, NFR-12).
import { Platform } from 'react-native';

import { applyRemote, allKeys, collectChanges, remainingDirty, type SyncRecord } from '@/lib/sync';
import { t } from '@/i18n';
import { emptyData, getState, setState, subscribe } from './store';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = getState().sync.token;
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(t('err.network'), 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? t('err.server'), res.status);
  return json as T;
}

async function signedIn(token: string, email: string) {
  // Everything already on the device is uploaded to the account.
  setState((s) => ({ ...s, sync: { token, email, cursor: 0, dirty: allKeys(s) } }));
  await syncNow();
}

export async function register(email: string, password: string) {
  const r = await api<{ token: string; email: string }>('/auth/register', 'POST', { email, password });
  await signedIn(r.token, r.email);
}

export async function signIn(email: string, password: string) {
  const r = await api<{ token: string; email: string }>('/auth/login', 'POST', { email, password });
  await signedIn(r.token, r.email);
}

/** Signing out keeps data on the device; it is re-uploaded if the user signs in again. */
export async function signOut() {
  await api('/auth/logout', 'POST', {}).catch(() => {});
  setState((s) => ({ ...s, sync: { cursor: 0, dirty: allKeys(s) } }));
}

export const requestPasswordReset = (email: string) => api('/auth/forgot', 'POST', { email });
export const resetPassword = (code: string, password: string) => api('/auth/reset', 'POST', { code, password });

/** FR-35: deletes the account on the server and every piece of data on this device. */
export async function deleteAccount() {
  await api('/account', 'DELETE');
  wipeLocalData();
}

export const wipeLocalData = () => setState((s) => ({ ...emptyData(), loaded: s.loaded }));

let inFlight: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (!getState().sync.token) return Promise.resolve();
  inFlight ??= (async () => {
    const s = getState();
    const sent: SyncRecord[] = collectChanges(s, s.sync.dirty);
    try {
      const r = await api<{ cursor: number; records: SyncRecord[] }>('/sync', 'POST', { since: s.sync.cursor, changes: sent });
      setState((cur) => {
        const merged = applyRemote(cur, r.records);
        return {
          ...cur, ...merged,
          sync: { ...cur.sync, cursor: r.cursor, dirty: remainingDirty(merged, cur.sync.dirty, sent), lastSyncAt: Date.now(), error: undefined },
        };
      });
    } catch (e) {
      const expired = e instanceof ApiError && e.status === 401;
      setState((cur) => ({
        ...cur,
        sync: expired ? { cursor: 0, dirty: allKeys(cur), error: t('err.sessionExpired') } : { ...cur.sync, error: (e as Error).message },
      }));
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Syncs shortly after local changes, every minute, and when the browser comes back online. */
export function startAutoSync() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastDirty = getState().sync.dirty;
  const unsub = subscribe(() => {
    const d = getState().sync.dirty;
    if (d === lastDirty) return;
    lastDirty = d;
    if (!d.length) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, 2000);
  });
  const interval = setInterval(syncNow, 60000);
  const online = () => { syncNow(); };
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', online);
  syncNow();
  return () => {
    unsub();
    clearTimeout(timer);
    clearInterval(interval);
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', online);
  };
}
