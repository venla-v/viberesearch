// Background sync engine (TR-3, NFR-12). Runs only when signed in. Changes
// are pushed shortly after they happen, on an interval, and when the device
// comes back online. Failures are silent apart from a status line: the app
// keeps working from local data.

import { useSyncExternalStore } from 'react';
import { api, ApiError, NetworkError } from '../api/client';
import { applySyncResponse, collectPendingChanges } from '../core/data';
import { onReconnect } from '../platform/network';
import { getState, onChange, update } from './store';

const BATCH = 400;
const DEBOUNCE_MS = 1500;
const INTERVAL_MS = 60_000;

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'expired';

let status: SyncStatus = 'idle';
const statusListeners = new Set<() => void>();
function setStatus(s: SyncStatus) {
  status = s;
  for (const l of statusListeners) l();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => status,
    () => status,
  );
}

let running: Promise<SyncStatus> | null = null;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function syncNow(): Promise<SyncStatus> {
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    let result: SyncStatus = 'idle';
    do {
      rerun = false;
      result = await runOnce();
    } while (rerun && result === 'idle');
    running = null;
    return result;
  })();
  return running;
}

async function runOnce(): Promise<SyncStatus> {
  const account = getState().account;
  if (!account || !account.token) return 'idle';
  setStatus('syncing');
  try {
    for (let guard = 0; guard < 100; guard++) {
      const d = getState();
      if (d.account?.token !== account.token) return 'idle'; // signed out meanwhile
      const changes = collectPendingChanges(d).slice(0, BATCH);
      const res = await api.sync(account.token, d.sync.cursor, changes);
      update((cur) =>
        cur.account?.token === account.token
          ? applySyncResponse(cur, changes, res.changes, res.cursor, Date.now())
          : cur,
      );
      const more = collectPendingChanges(getState()).length > 0 && changes.length === BATCH;
      if (!res.hasMore && !more) break;
    }
    setStatus('idle');
    return 'idle';
  } catch (e) {
    if (e instanceof NetworkError) {
      setStatus('offline');
      return 'offline';
    }
    if (e instanceof ApiError && e.status === 401) {
      update((cur) => ({
        ...cur,
        account: cur.account ? { ...cur.account, token: '' } : null,
        sync: { ...cur.sync, lastError: 'session_expired' },
      }));
      setStatus('expired');
      return 'expired';
    }
    console.error('Sync failed', e);
    update((cur) => ({ ...cur, sync: { ...cur.sync, lastError: e instanceof Error ? e.message : 'error' } }));
    setStatus('error');
    return 'error';
  }
}

function schedule(delay = DEBOUNCE_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, delay);
}

let started = false;

/** Starts automatic background sync. Safe to call more than once. */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  onChange((prev, next) => {
    if (!next.account?.token) return;
    if (prev.sync.pending !== next.sync.pending && Object.keys(next.sync.pending).length > 0) schedule();
    if (prev.account?.token !== next.account.token) schedule(0);
  });
  setInterval(() => {
    if (getState().account?.token) void syncNow();
  }, INTERVAL_MS);
  onReconnect(() => {
    if (getState().account?.token) schedule(0);
  });
  if (getState().account?.token) schedule(0);
}
