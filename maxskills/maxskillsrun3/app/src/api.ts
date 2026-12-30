import { pendingChanges, useStore } from './store';

// Set EXPO_PUBLIC_API_URL for devices; an Android emulator reaches the host at http://10.0.2.2:4000.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = useStore.getState().account?.token;
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'No connection to the server. Your data is safe on this device.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data;
}

let running: Promise<void> | null = null;

// Push local edits, pull everything newer than our cursor, merge last-write-wins.
export function syncNow(): Promise<void> {
  running ??= (async () => {
    const account = useStore.getState().account;
    if (!account) return;
    const pushedAt = Date.now();
    try {
      const res = await api<{ cursor: number; changes: any }>('/sync', 'POST', { cursor: account.cursor, changes: pendingChanges() });
      if (useStore.getState().account?.token !== account.token) return; // signed out meanwhile
      useStore.getState().mergeRemote(res.changes, res.cursor, pushedAt);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) useStore.getState().setAccount(null);
      useStore.getState().setSyncError((e as Error).message);
    }
  })().finally(() => (running = null));
  return running;
}

// Sync in the background: shortly after each change, every minute, and when the browser comes back online.
export function startBackgroundSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(syncNow, 3000);
  };
  const unsub = useStore.subscribe((s, prev) => {
    if (s.account && (s.sessions !== prev.sessions || s.templates !== prev.templates || s.exercises !== prev.exercises || s.bodyweight !== prev.bodyweight || s.settings !== prev.settings)) soon();
  });
  const interval = setInterval(syncNow, 60_000);
  const g = globalThis as any;
  g.addEventListener?.('online', syncNow);
  syncNow();
  return () => {
    unsub();
    clearInterval(interval);
    clearTimeout(timer);
    g.removeEventListener?.('online', syncNow);
  };
}
