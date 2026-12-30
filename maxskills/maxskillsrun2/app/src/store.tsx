import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppData, Collection, Syncable } from './core/types';
import { builtInExercises } from './core/library';
import { mergeChanges, pendingChanges } from './core/sync';
import { api } from './api';

const KEY = 'liftlog-data-v1';
export type SyncState = 'idle' | 'syncing' | 'error' | 'expired';

export const emptyData = (): AppData => ({
  exercises: builtInExercises(), templates: [], sessions: [], bodyweights: [], settings: { unit: 'kg' },
});

/** Built-ins come from code, so library updates reach existing users (NFR-33). */
function normalize(stored: Partial<AppData>): AppData {
  const base = emptyData();
  return {
    ...base, ...stored,
    settings: { ...base.settings, ...stored.settings },
    exercises: [...base.exercises, ...(stored.exercises ?? []).filter(e => !e.builtIn)],
  };
}

interface Store {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  upsert: <T extends Syncable>(c: Collection, record: T) => void;
  remove: (c: Exclude<Collection, 'exercises'>, id: string) => void;
  sync: () => Promise<void>;
  syncState: SyncState;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ children, fallback }: { children: React.ReactNode; fallback: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [edits, setEdits] = useState(0); // bumps on user edits only, to trigger sync
  const ref = useRef<AppData | null>(null);
  ref.current = data;
  const syncing = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(raw => setData(raw ? normalize(JSON.parse(raw)) : emptyData()))
      .catch(() => setData(emptyData()));
  }, []);

  // Persist every change immediately so nothing is lost on crash or close (NFR-13).
  useEffect(() => {
    if (data) AsyncStorage.setItem(KEY, JSON.stringify({ ...data, exercises: data.exercises.filter(e => !e.builtIn) }));
  }, [data]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData(d => (d ? fn(d) : d));
    setEdits(n => n + 1);
  }, []);

  const upsert = useCallback(<T extends Syncable>(c: Collection, record: T) => update(d => {
    const list = d[c] as unknown as Syncable[];
    const r = { ...record, updatedAt: Date.now() };
    return { ...d, [c]: list.some(x => x.id === r.id) ? list.map(x => (x.id === r.id ? r : x)) : [...list, r] };
  }), [update]);

  // Tombstone without the personal data, so the deletion syncs but the content is gone.
  const remove = useCallback((c: Exclude<Collection, 'exercises'>, id: string) => update(d => ({
    ...d, [c]: (d[c] as Syncable[]).map(x => (x.id === id ? { id, updatedAt: Date.now(), deleted: true } : x)),
  })), [update]);

  const sync = useCallback(async () => {
    const d = ref.current;
    if (!d?.account || syncing.current) return;
    syncing.current = true;
    setSyncState('syncing');
    const started = Date.now();
    try {
      const res = await api.sync(d.account.token, d.account.cursor, pendingChanges(d, d.account.lastSyncAt ?? 0));
      setData(cur => (cur?.account ? {
        ...mergeChanges(cur, res.changes),
        account: { ...cur.account, cursor: res.cursor, lastSyncAt: started },
      } : cur));
      setSyncState('idle');
    } catch (e: any) {
      if (e.status === 401) {
        setData(cur => (cur ? { ...cur, account: undefined } : cur));
        setSyncState('expired');
      } else setSyncState('error');
    } finally {
      syncing.current = false;
    }
  }, []);

  // Sync automatically: shortly after edits, every minute, and when the connection or app comes back (NFR-12).
  const signedIn = !!data?.account;
  useEffect(() => {
    if (!signedIn) return;
    const id = setTimeout(sync, 1500);
    return () => clearTimeout(id);
  }, [edits, signedIn, sync]);
  useEffect(() => {
    if (!signedIn) return;
    const id = setInterval(sync, 60000);
    const sub = AppState.addEventListener('change', s => s === 'active' && sync());
    if (Platform.OS === 'web') window.addEventListener('online', sync);
    return () => {
      clearInterval(id);
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', sync);
    };
  }, [signedIn, sync]);

  if (!data) return <>{fallback}</>;
  return <Ctx.Provider value={{ data, update, upsert, remove, sync, syncState }}>{children}</Ctx.Provider>;
}
