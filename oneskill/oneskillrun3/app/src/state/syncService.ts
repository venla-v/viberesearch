/**
 * Background sync and account actions (FR-31, NFR-12). The app never waits for the
 * network: changes are saved locally first, and sync runs on start, a few seconds after
 * each change, when connectivity returns, and every minute while signed in.
 */
import NetInfo from '@react-native-community/netinfo';
import { buildPush, markAllDirty, mergeSyncResponse } from '../core/sync';
import { t } from '../i18n';
import { api, ApiError, type AuthResult } from './api';
import { useStore } from './store';
import { tokenStore } from './tokenStore';

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = doSync().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

async function doSync(): Promise<void> {
  const s0 = useStore.getState();
  if (!s0.account) return;
  const token = await tokenStore.get();
  if (!token) {
    useStore.setState({ account: null, syncStatus: { state: 'idle', sessionExpired: true } });
    return;
  }
  useStore.setState({ syncStatus: { ...s0.syncStatus, state: 'syncing' } });
  try {
    const pushed = buildPush(s0.collections, s0.dirty);
    const res = await api.sync(token, { cursor: s0.syncMeta.cursor, changes: pushed });
    // Merge against the *current* state: the user may have logged sets while we waited.
    const s = useStore.getState();
    const merged = mergeSyncResponse(s.collections, s.dirty, pushed, res, Date.now(), t('settings.conflictSuffix'));
    useStore.setState({
      collections: merged.collections,
      dirty: merged.dirty,
      syncMeta: { cursor: merged.cursor, lastSyncAt: Date.now() },
      syncStatus: {
        state: 'idle',
        conflictCopies: (s.syncStatus.conflictCopies ?? 0) + merged.conflictCopies || undefined,
      },
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await tokenStore.clear();
      useStore.setState({ account: null, syncStatus: { state: 'idle', sessionExpired: true } });
      return;
    }
    const msg = e instanceof ApiError && e.status === 0 ? 'offline' : (e as Error).message;
    useStore.setState({ syncStatus: { state: 'error', error: msg } });
  }
}

let started = false;

/** Starts automatic sync triggers. Safe to call more than once. */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  useStore.subscribe((s, prev) => {
    if (s.dirty !== prev.dirty && Object.keys(s.dirty).length > 0 && s.account) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), 3000);
    }
  });
  let wasConnected = true;
  NetInfo.addEventListener((st) => {
    const connected = st.isConnected !== false;
    if (connected && !wasConnected) void syncNow();
    wasConnected = connected;
  });
  setInterval(() => void syncNow(), 60000);
  void syncNow();
}

async function afterAuth(r: AuthResult, mergeLocal: boolean) {
  await tokenStore.set(r.token);
  useStore.setState((s) => ({
    account: { email: r.user.email },
    // Upload everything already on this device into the account (merge, never wipe).
    dirty: mergeLocal ? { ...s.dirty, ...markAllDirty(s.collections) } : s.dirty,
    syncMeta: mergeLocal ? { cursor: 0, lastSyncAt: null } : s.syncMeta,
    syncStatus: { state: 'idle' },
  }));
  await syncNow();
}

export async function signIn(email: string, password: string) {
  await afterAuth(await api.login(email, password), true);
}

export async function register(email: string, password: string) {
  await afterAuth(await api.register(email, password), true);
}

export async function resetPassword(email: string, code: string, password: string) {
  await afterAuth(await api.reset(email, code, password), true);
}

export async function changePassword(current: string, next: string) {
  const token = await tokenStore.get();
  if (!token) throw new ApiError(401, 'Not signed in');
  const r = await api.changePassword(token, current, next);
  await tokenStore.set(r.token);
}

export async function signOut() {
  await syncNow().catch(() => undefined);
  const token = await tokenStore.get();
  if (token) await api.logout(token).catch(() => undefined);
  await tokenStore.clear();
  useStore.setState({ account: null, syncMeta: { cursor: 0, lastSyncAt: null }, syncStatus: { state: 'idle' } });
}

export async function exportAccountJson(): Promise<string> {
  const token = await tokenStore.get();
  if (!token) throw new ApiError(401, 'Not signed in');
  return JSON.stringify(await api.exportAccount(token), null, 2);
}

/** FR-35: deletes the server account and all its data, then erases this device. */
export async function deleteAccount(password: string) {
  const token = await tokenStore.get();
  if (!token) throw new ApiError(401, 'Not signed in');
  await api.deleteAccount(token, password);
  await tokenStore.clear();
  useStore.getState().eraseLocalData();
}
