import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { api, ApiError, NetworkError } from './api';
import { getToken, setToken } from './tokenStorage';
import { useDataStore } from '@/state/dataStore';
import { applyRemote, collectChanges, type RemoteRecord } from '@/core/sync';

/** Background sync (TR-3, NFR-12): runs on start, on changes (debounced), periodically and on reconnect. */

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

interface SyncUi {
  status: SyncStatus;
  error?: string;
  signedIn: boolean;
}

export const useSyncUi = create<SyncUi>(() => ({ status: 'idle', signedIn: false }));

let running: Promise<void> | null = null;
let again = false;

interface SyncServerResponse {
  cursor: number;
  hasMore: boolean;
  conflicts: number;
  records: RemoteRecord[];
}

async function runOnce(): Promise<void> {
  const token = await getToken();
  useSyncUi.setState({ signedIn: !!token });
  if (!token) return;
  useSyncUi.setState({ status: 'syncing', error: undefined });
  try {
    let first = true;
    // Loop: push dirty records with the first request, then page through remaining pulls.
    for (let page = 0; page < 100; page++) {
      const st = useDataStore.getState();
      const changes = first ? collectChanges(st.data, st.dirty) : [];
      const pushed = new Map(changes.map((c) => [`${c.collection}/${c.id}`, c.updatedAt]));
      const res = await api<SyncServerResponse>('POST', '/sync', { cursor: st.sync.cursor, changes });
      // Re-read state: the user may have logged sets while the request was in flight.
      const now = useDataStore.getState();
      const merged = applyRemote(now.data, now.dirty, pushed, res.records);
      now.replaceFromSync(merged.state, merged.dirty, { cursor: res.cursor, lastSyncAt: Date.now() });
      first = false;
      if (!res.hasMore) break;
    }
    useSyncUi.setState({ status: 'idle' });
  } catch (e) {
    if (e instanceof NetworkError) useSyncUi.setState({ status: 'offline' });
    else if (e instanceof ApiError && e.status === 401) {
      // Session expired or revoked: keep local data, ask the user to sign in again.
      await setToken(null);
      useSyncUi.setState({ status: 'error', error: e.message, signedIn: false });
    } else useSyncUi.setState({ status: 'error', error: (e as Error).message });
  }
}

/** Runs a sync; concurrent calls coalesce into one follow-up run. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

let debounce: ReturnType<typeof setTimeout> | null = null;
function scheduleSync(delayMs = 3000) {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => {
    debounce = null;
    void syncNow();
  }, delayMs);
}

let started = false;
/** Starts background sync triggers. Safe to call more than once. */
export function startSyncEngine(): () => void {
  if (started) return () => {};
  started = true;
  void getToken().then((t) => {
    useSyncUi.setState({ signedIn: !!t });
    if (t) void syncNow();
  });
  const unsub = useDataStore.subscribe((st, prev) => {
    if (st.dirty !== prev.dirty && Object.keys(st.dirty).length > 0 && useSyncUi.getState().signedIn) scheduleSync();
  });
  const interval = setInterval(() => {
    if (useSyncUi.getState().signedIn) void syncNow();
  }, 60_000);
  const appState = AppState.addEventListener('change', (s) => {
    if (s === 'active' && useSyncUi.getState().signedIn) void syncNow();
  });
  const onOnline = () => useSyncUi.getState().signedIn && void syncNow();
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', onOnline);
  return () => {
    started = false;
    unsub();
    clearInterval(interval);
    appState.remove();
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', onOnline);
  };
}
