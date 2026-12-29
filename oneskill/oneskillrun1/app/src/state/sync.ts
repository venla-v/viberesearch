import { AppState as RNAppState, Platform } from 'react-native';
import { localChanges, mergeRemote, type ChangeRecord, type Collection, type SyncResponse } from '../core/sync';
import type { BodyweightEntry, Exercise, Settings, WorkoutSession, WorkoutTemplate } from '../core/types';
import { api, ApiError, NetworkError, type AuthResponse } from '../lib/api';
import { clearLocalData, getDataGeneration, noteTimestamp, SIGNED_OUT, useStore, type AppState } from './store';

/** Records per push request, to stay well under the server's request limits. */
const PUSH_BATCH = 500;

/**
 * Background sync with the backend (TR-3, NFR-12). Runs only when signed in:
 * on start, shortly after any data change, every minute, when the app returns
 * to the foreground and when the browser comes back online.
 */

const SLICE: Record<Collection, keyof AppState> = {
  exercises: 'customExercises',
  templates: 'templates',
  sessions: 'sessions',
  bodyweight: 'bodyweight',
  settings: 'settings',
};

let inFlight: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (inFlight) {
    again = true;
    return inFlight;
  }
  inFlight = runSync().finally(() => {
    inFlight = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return inFlight;
}

async function runSync(): Promise<void> {
  const start = useStore.getState();
  const token = start.auth.token;
  if (!token) return;
  const generation = getDataGeneration();
  // Stop applying results if the user signed out or wiped local data meanwhile.
  const stale = () => getDataGeneration() !== generation || useStore.getState().auth.token !== token;
  useStore.setState({ sync: { status: 'syncing' } });
  const since = start.auth.lastPushAt;
  const all: ChangeRecord[] = [
    ...localChanges('exercises', start.customExercises, since),
    ...localChanges('templates', start.templates, since),
    ...localChanges('sessions', start.sessions, since),
    ...localChanges('bodyweight', start.bodyweight, since),
    ...localChanges('settings', start.settings.updatedAt > 0 ? [start.settings] : [], since),
  ];
  // Every later local edit is stamped above this mark (see stamp() in store.ts), so it is pushed next time.
  const pushedUpTo = all.reduce((m, c) => Math.max(m, c.updatedAt), since);
  let cursor = start.auth.cursor;
  let conflicts = 0;
  try {
    let offset = 0;
    for (let page = 0; page < 10000; page++) {
      const changes = all.slice(offset, offset + PUSH_BATCH);
      offset += changes.length;
      const res = await api<SyncResponse & { more?: boolean }>('POST', '/sync', { cursor, changes }, token);
      if (stale()) return;
      applyRemote(res.changes);
      conflicts += res.conflicts;
      cursor = res.cursor;
      if (!res.more && offset >= all.length) break;
    }
    if (stale()) return;
    useStore.setState((s) => ({
      auth: { ...s.auth, cursor, lastPushAt: pushedUpTo, lastSyncAt: Date.now(), conflicts: s.auth.conflicts + conflicts },
      sync: { status: 'idle' },
    }));
  } catch (e) {
    if (stale()) return;
    if (e instanceof ApiError && e.status === 401) {
      useStore.setState({ auth: { ...SIGNED_OUT, sessionExpired: true }, sync: { status: 'idle' } });
    } else if (e instanceof NetworkError) {
      useStore.setState({ sync: { status: 'offline' } });
    } else {
      useStore.setState({ sync: { status: 'error', error: e instanceof Error ? e.message : String(e) } });
    }
  }
}

function applyRemote(changes: ChangeRecord[]) {
  if (changes.length === 0) return;
  const by: Partial<Record<Collection, ChangeRecord['data'][]>> = {};
  for (const c of changes) {
    (by[c.collection] ??= []).push(c.data);
    noteTimestamp(c.updatedAt);
  }
  useStore.setState((s) => {
    const patch: Partial<AppState> = {};
    if (by.exercises) patch.customExercises = mergeRemote(s.customExercises, by.exercises as Exercise[]);
    if (by.templates) patch.templates = mergeRemote(s.templates, by.templates as WorkoutTemplate[]);
    if (by.sessions) patch.sessions = mergeRemote(s.sessions, by.sessions as WorkoutSession[]);
    if (by.bodyweight) patch.bodyweight = mergeRemote(s.bodyweight, by.bodyweight as BodyweightEntry[]);
    if (by.settings) {
      const remote = (by.settings as Settings[]).find((x) => x.id === 'settings');
      if (remote && remote.updatedAt >= s.settings.updatedAt) patch.settings = { ...s.settings, ...remote };
    }
    return patch;
  });
}

// ---------- auth actions ----------

/** Called after sign-in: everything local is pushed and everything remote pulled. */
export function onSignedIn(res: AuthResponse) {
  useStore.setState({
    auth: { ...SIGNED_OUT, token: res.token, email: res.user.email, provider: res.user.provider },
  });
  void syncNow();
}

export async function signOut(removeLocalData: boolean) {
  const token = useStore.getState().auth.token;
  if (token && !removeLocalData) await syncNow().catch(() => {});
  if (token) api('POST', '/auth/logout', {}, token).catch(() => {});
  if (removeLocalData) clearLocalData();
  else useStore.setState({ auth: SIGNED_OUT, sync: { status: 'idle' } });
}

// ---------- automatic triggers ----------

let started = false;
export function startAutoSync() {
  if (started) return;
  started = true;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  useStore.subscribe((s, prev) => {
    if (!s.auth.token) return;
    const dataChanged = (Object.values(SLICE) as (keyof AppState)[]).some((k) => s[k] !== prev[k]);
    const signedIn = s.auth.token !== prev.auth.token;
    if (dataChanged || signedIn) {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void syncNow(), 3000);
    }
  });
  setInterval(() => void syncNow(), 60_000);
  RNAppState.addEventListener('change', (st) => st === 'active' && void syncNow());
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncNow());
  }
  void syncNow();
}
