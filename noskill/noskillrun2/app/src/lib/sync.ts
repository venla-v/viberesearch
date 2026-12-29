import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { applySyncResponse, collectChanges } from '../core/sync';
import { dataSnapshot, useData } from '../store/data';
import { api, ApiError } from './api';

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline' | 'error' | 'expired';

export const useSyncStatus = create<{ status: SyncStatus; lastSyncedAt: number | null; conflicts: number }>(() => ({
  status: 'idle',
  lastSyncedAt: null,
  conflicts: 0,
}));

const BATCH = 500;
let running: Promise<SyncStatus> | null = null;
let again = false;

/** Pushes local changes and pulls remote ones until both sides are up to date (NFR-12). */
export function syncNow(): Promise<SyncStatus> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let status: SyncStatus = 'ok';
    try {
      do {
        again = false;
        status = await runOnce();
      } while (again && status === 'ok');
    } finally {
      running = null;
    }
    return status;
  })();
  return running;
}

async function runOnce(): Promise<SyncStatus> {
  const auth = useData.getState().auth;
  if (!auth || auth.expired) return 'idle';
  useSyncStatus.setState({ status: 'syncing' });
  try {
    for (let i = 0; i < 100; i++) {
      const meta = useData.getState().syncMeta;
      const changes = collectChanges(dataSnapshot(), meta).slice(0, BATCH);
      const res = await api.sync(auth.token, meta.cursor, changes);
      // Re-read state: the user may have edited while the request was in flight.
      const merged = applySyncResponse(dataSnapshot(), useData.getState().syncMeta, changes, res);
      useData.getState().replaceData(merged.state, merged.meta);
      if (res.conflicts) useSyncStatus.setState((s) => ({ conflicts: s.conflicts + res.conflicts }));
      const remaining = collectChanges(dataSnapshot(), useData.getState().syncMeta).length;
      if (!res.more && (remaining === 0 || changes.length === 0)) break;
    }
    useSyncStatus.setState({ status: 'ok', lastSyncedAt: Date.now() });
    return 'ok';
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      const a = useData.getState().auth;
      if (a) useData.setState({ auth: { ...a, expired: true } });
      useSyncStatus.setState({ status: 'expired' });
      return 'expired';
    }
    const status: SyncStatus = e instanceof ApiError && e.status === 0 ? 'offline' : 'error';
    if (!(e instanceof ApiError)) console.error('[sync]', e);
    useSyncStatus.setState({ status });
    return status;
  }
}

/** Keeps data in sync in the background: on start, after changes, periodically, and when back online. */
export function useAutoSync() {
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const schedule = (ms: number) => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void syncNow(), ms);
    };
    schedule(500);
    const unsub = useData.subscribe((s, prev) => {
      if (s.syncMeta.dirty !== prev.syncMeta.dirty && Object.keys(s.syncMeta.dirty).length) schedule(2000);
      if (s.auth && !prev.auth) schedule(100);
    });
    const interval = setInterval(() => void syncNow(), 60_000);
    const appState = AppState.addEventListener('change', (st) => st === 'active' && schedule(300));
    const onOnline = () => schedule(300);
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', onOnline);
    return () => {
      unsub();
      clearInterval(interval);
      appState.remove();
      if (debounce) clearTimeout(debounce);
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', onOnline);
    };
  }, []);
}
