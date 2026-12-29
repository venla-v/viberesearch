import { AppState, Platform } from 'react-native';
import { api, ApiError, NetworkError, type ApiUser } from '../api/client';
import { applyServerChanges, collectChanges, keyOf, markAllUnsynced, pruneSyncedTombstones } from '../core/sync';
import { actions, resetLocalData, useStore, type Account } from './store';

/**
 * Background sync (TR-3, NFR-12). Runs only when signed in. Triggers: app
 * start, foreground, network back online (web), a few seconds after any local
 * change, and every minute as a fallback. Without a connection it simply
 * retries later; the app keeps working on local data.
 */

const BATCH = 1000;
let inFlight: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (inFlight) {
    again = true;
    return inFlight;
  }
  inFlight = run().finally(() => {
    inFlight = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return inFlight;
}

async function run(): Promise<void> {
  const s = useStore.getState();
  if (!s.hydrated || !s.account) return;
  const token = s.account.token;
  const data = actions.getSyncData();
  // Push in batches (the server accepts up to 5000 per request); leftovers go in the next round.
  const changes = collectChanges(data).slice(0, BATCH);
  const pushed = new Map(changes.map((c) => [keyOf(c.kind, c.id), c.updatedAt]));
  actions.setSync({ status: 'syncing', error: null });
  try {
    const res = await api.sync(token, s.sync.cursor, changes);
    // The account may have changed (signed out) while the request was in flight.
    if (useStore.getState().account?.token !== token) return;
    const merged = pruneSyncedTombstones(applyServerChanges(actions.getSyncData(), res.records, pushed));
    actions.setSyncData(merged);
    actions.setSync({ cursor: res.cursor, lastSyncAt: Date.now(), status: 'idle', error: null });
    // Edits made while the request was in flight: push them right away. The
    // key comparison guarantees this cannot loop on a record that stays dirty.
    const remaining = collectChanges(actions.getSyncData());
    if (remaining.some((c) => pushed.get(keyOf(c.kind, c.id)) !== c.updatedAt)) again = true;
  } catch (e) {
    if (e instanceof NetworkError) {
      actions.setSync({ status: 'offline', error: null });
    } else if (e instanceof ApiError && e.status === 401) {
      // Session expired or revoked: keep local data, ask the user to sign in again.
      actions.setAccount(null);
      actions.setSync({ status: 'error', error: 'Your session expired. Sign in again to keep syncing.' });
    } else {
      actions.setSync({ status: 'error', error: (e as Error).message });
    }
  }
}

/** After sign-in: local data (also from offline use) is merged into the account. */
export async function onSignedIn(token: string, user: ApiUser): Promise<void> {
  const account: Account = { token, userId: user.id, email: user.email, hasPassword: user.hasPassword, providers: user.providers };
  actions.setSyncData(markAllUnsynced(actions.getSyncData()));
  actions.setSync({ cursor: 0, lastSyncAt: null, status: 'idle', error: null });
  actions.setAccount(account);
  await syncNow();
}

export function hasUnsyncedChanges(): boolean {
  return collectChanges(actions.getSyncData()).length > 0;
}

/** Sign out: final sync attempt, revoke the session, remove account data from this device. */
export async function signOut(): Promise<void> {
  const a = useStore.getState().account;
  if (a) {
    await syncNow();
    try {
      await api.logout(a.token);
    } catch {
      // offline: the session expires on its own
    }
  }
  await resetLocalData();
}

/** FR-35: delete the account and every piece of its data, server and device. */
export async function deleteAccount(): Promise<void> {
  const a = useStore.getState().account;
  if (a) await api.deleteAccount(a.token);
  await resetLocalData();
}

let started = false;
export function startSyncEngine(): () => void {
  if (started) return () => {};
  started = true;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const unsub = useStore.subscribe((state, prev) => {
    if (!state.account) return;
    const changed =
      state.workouts !== prev.workouts ||
      state.templates !== prev.templates ||
      state.customExercises !== prev.customExercises ||
      state.bodyweights !== prev.bodyweights ||
      state.settings !== prev.settings;
    if (changed && !inFlight) {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void syncNow(), 3000);
    }
  });
  const interval = setInterval(() => void syncNow(), 60_000);
  const appState = AppState.addEventListener('change', (st) => {
    if (st === 'active') void syncNow();
  });
  const onOnline = () => void syncNow();
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', onOnline);
  void syncNow();
  return () => {
    started = false;
    unsub();
    clearInterval(interval);
    appState.remove();
    if (debounce) clearTimeout(debounce);
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', onOnline);
  };
}
