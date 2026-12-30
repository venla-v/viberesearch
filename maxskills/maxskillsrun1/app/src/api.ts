import { getState, setState, wipeLocal } from './store';
import { localChanges, mergeRemote, type Change } from './logic/sync';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) setState((s) => ({ ...s, account: null })); // expired/revoked session
    throw new ApiError(json.error ?? 'network');
  }
  return json as T;
}

const token = () => getState().account?.token;

export async function signIn(mode: 'login' | 'signup', email: string, password: string) {
  const r = await call<{ token: string; email: string }>('POST', `/auth/${mode}`, { email, password });
  // lastPush 0: everything already on the device is uploaded to the account on first sync.
  setState((s) => ({ ...s, account: { email: r.email, token: r.token, cursor: 0, lastPush: 0 } }));
  await syncNow();
}

export const forgotPassword = (email: string) => call('POST', '/auth/forgot', { email });
export const resetPassword = (email: string, code: string, password: string) => call('POST', '/auth/reset', { email, code, password });

let syncing: Promise<void> | null = null;
/** Push local changes and pull remote ones. Safe to call often; concurrent calls share one request. */
export function syncNow(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    const acc = getState().account;
    if (!acc) return;
    const started = Date.now();
    const changes = localChanges(getState().data, acc.lastPush);
    const r = await call<{ cursor: number; changes: Change[] }>('POST', '/sync', { since: acc.cursor, changes }, acc.token);
    setState((s) => ({
      ...s,
      data: mergeRemote(s.data, r.changes),
      account: s.account && { ...s.account, cursor: r.cursor, lastPush: started - 1, lastSyncAt: Date.now() },
    }));
  })().finally(() => { syncing = null; });
  return syncing;
}

export async function signOut() {
  const acc = getState().account;
  if (!acc) return;
  await syncNow(); // throws if offline, so unsynced data is never wiped
  await call('POST', '/auth/logout', {}, acc.token).catch(() => undefined);
  wipeLocal();
}

export async function deleteAccount() {
  const t = token();
  if (t) await call('DELETE', '/account', undefined, t);
  wipeLocal();
}
