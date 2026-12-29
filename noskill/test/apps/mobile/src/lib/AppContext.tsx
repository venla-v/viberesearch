import * as Crypto from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, LocalStore, SyncEngine, type Settings } from '@gym/core';
import { ApiClient } from './api';
import { openAppDatabase } from './db';
import { initCrashReporting, reportError } from './errorReporting';
import { SyncManager, type SyncState, type SyncStatus } from './syncManager';

export type { SyncStatus } from './syncManager';

interface AppValue {
  store: LocalStore;
  api: ApiClient;
  settings: Settings;
  /** Increments whenever local data changes (own writes or sync), so screens can reload. */
  dataVersion: number;
  signedIn: boolean;
  email: string | null;
  syncStatus: SyncStatus;
  lastSyncAt: number | null;
  /** Run a write, then refresh screens and schedule a background sync. */
  mutate<T>(fn: (store: LocalStore) => Promise<T>): Promise<T>;
  syncNow(): Promise<void>;
  refreshSettings(): Promise<void>;
}

const Ctx = createContext<AppValue | null>(null);

interface Services {
  store: LocalStore;
  api: ApiClient;
  sync: SyncManager;
}

export function AppProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [services, setServices] = useState<Services | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);
  const [auth, setAuth] = useState<{ signedIn: boolean; email: string | null }>({ signedIn: false, email: null });
  const [syncState, setSyncState] = useState<SyncState>({ status: 'signedOut', lastSyncAt: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = await openAppDatabase();
      const store = new LocalStore(db, { newId: Crypto.randomUUID });
      await store.init();
      const api = new ApiClient();
      await api.load();
      await initCrashReporting((await store.getMeta('crashReportingConsent')) === 'true');
      const last = await store.getMeta('lastSyncAt');
      const sync = new SyncManager(api, new SyncEngine(store, (req) => api.sync(req)), last ? Number(last) : null);
      if (cancelled) return;
      setSettings(await store.getSettings());
      setAuth({ signedIn: api.signedIn, email: api.email });
      setSyncState(sync.state);
      setServices({ store, api, sync });
    })().catch((e) => reportError(e));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!services) return;
    const { store, api, sync } = services;
    const unsubSync = sync.subscribe(setSyncState);
    const unsubAuth = api.onChange((signedIn) => setAuth({ signedIn, email: api.email }));
    sync.start(async () => {
      setSettings(await store.getSettings());
      setDataVersion((v) => v + 1);
    });
    return () => {
      unsubSync();
      unsubAuth();
      sync.stop();
    };
  }, [services]);

  const value = useMemo<AppValue | null>(() => {
    if (!services) return null;
    const { store, api, sync } = services;
    return {
      store,
      api,
      settings,
      dataVersion,
      signedIn: auth.signedIn,
      email: auth.email,
      syncStatus: syncState.status,
      lastSyncAt: syncState.lastSyncAt,
      async mutate(fn) {
        const r = await fn(store);
        setDataVersion((v) => v + 1);
        sync.schedule();
        return r;
      },
      syncNow: () => sync.syncNow(),
      async refreshSettings() {
        setSettings(await store.getSettings());
        setDataVersion((v) => v + 1);
      },
    };
  }, [services, settings, dataVersion, auth, syncState]);

  if (!value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

/**
 * Loads data from the local store and reloads it when the screen gains focus or data changes.
 */
export function useData<T>(loader: (store: LocalStore) => Promise<T>, deps: unknown[] = []): { data: T | undefined; reload: () => void } {
  const { store, dataVersion } = useApp();
  const [data, setData] = useState<T>();
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });
  const depsKey = JSON.stringify(deps);

  const load = useCallback(() => {
    let active = true;
    loaderRef
      .current(store)
      .then((d) => active && setData(d))
      .catch((e) => reportError(e));
    return () => {
      active = false;
    };
    // depsKey and dataVersion are deliberate triggers for reloading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, dataVersion, tick, depsKey]);

  useFocusEffect(load);
  return { data, reload: () => setTick((t) => t + 1) };
}
