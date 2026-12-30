import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Bodyweight, Exercise, Rec, Template, Unit, Workout } from './logic/types';
import { mergeRecords } from './logic/sync';
import { finishWorkout, newWorkout } from './logic/workout';
import { BUILTIN } from './library';
import { api, ApiError } from './api';

export interface Settings extends Rec { unit: Unit }
export interface Data {
  exercises: Exercise[]; // custom exercises only; built-ins come from the library
  templates: Template[];
  workouts: Workout[];
  bodyweights: Bodyweight[];
  settings: Settings[]; // a single record with id 'settings', kept as a list so it syncs like the rest
}
export type Kind = keyof Data;
const KINDS: Kind[] = ['exercises', 'templates', 'workouts', 'bodyweights', 'settings'];
interface Account { email: string; token: string }
interface SyncMeta { cursor: number; lastPush: number; lastSyncAt?: number; error?: string }

const EMPTY: Data = { exercises: [], templates: [], workouts: [], bodyweights: [], settings: [{ id: 'settings', updatedAt: 0, unit: 'kg' }] };
const EMPTY_META: SyncMeta = { cursor: 0, lastPush: 0 };
const K = { data: 'gymlog:data', active: 'gymlog:active', account: 'gymlog:account', meta: 'gymlog:sync' };

const alive = <T extends Rec>(xs: T[]) => xs.filter((x) => !x.deleted);

function useStoreValue() {
  const [loaded, setLoaded] = useState(false);
  const [data, setData] = useState<Data>(EMPTY);
  const [active, setActiveState] = useState<Workout | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [meta, setMeta] = useState<SyncMeta>(EMPTY_META);
  const [syncing, setSyncing] = useState(false);
  const ref = useRef({ data, account, meta });
  ref.current = { data, account, meta };

  // Load everything once at start-up.
  useEffect(() => {
    (async () => {
      const [d, a, acc, m] = await Promise.all(Object.values(K).map((k) => AsyncStorage.getItem(k)));
      if (d) setData({ ...EMPTY, ...JSON.parse(d) });
      if (a) setActiveState(JSON.parse(a));
      if (acc) setAccount(JSON.parse(acc));
      if (m) setMeta(JSON.parse(m));
      setLoaded(true);
    })();
  }, []);

  // Persist each slice as soon as it changes, so nothing is lost if the app is closed or crashes.
  // shortcut: whole slices are rewritten as JSON; move to SQLite/IndexedDB if histories grow past a few MB.
  useEffect(() => { if (loaded) AsyncStorage.setItem(K.data, JSON.stringify(data)); }, [data, loaded]);
  useEffect(() => { if (loaded) (active ? AsyncStorage.setItem(K.active, JSON.stringify(active)) : AsyncStorage.removeItem(K.active)); }, [active, loaded]);
  useEffect(() => { if (loaded) (account ? AsyncStorage.setItem(K.account, JSON.stringify(account)) : AsyncStorage.removeItem(K.account)); }, [account, loaded]);
  useEffect(() => { if (loaded) AsyncStorage.setItem(K.meta, JSON.stringify(meta)); }, [meta, loaded]);

  const upsert = useCallback(<T extends Rec>(kind: Kind, rec: T) => {
    setData((d) => {
      const r = { ...rec, updatedAt: Math.max(Date.now(), rec.updatedAt + 1) };
      const list = (d[kind] as unknown as Rec[]).filter((x) => x.id !== r.id);
      return { ...d, [kind]: [...list, r] };
    });
  }, []);

  /** Deletion leaves a tombstone (id + time only) so it syncs to other devices. */
  const remove = useCallback((kind: Kind, id: string) => {
    setData((d) => ({ ...d, [kind]: [...(d[kind] as unknown as Rec[]).filter((x) => x.id !== id), { id, updatedAt: Date.now(), deleted: true }] }));
  }, []);

  const sync = useCallback(async () => {
    const { data: d, account: acc, meta: m } = ref.current;
    if (!acc) return;
    setSyncing(true);
    const started = Date.now();
    try {
      const changes = KINDS.flatMap((kind) => (d[kind] as Rec[]).filter((r) => r.updatedAt > m.lastPush).map((record) => ({ kind, record })));
      const res = await api<{ cursor: number; changes: { kind: Kind; record: Rec }[] }>('/sync', { body: { cursor: m.cursor, changes }, token: acc.token });
      if (res.changes.length)
        setData((cur) => {
          const next = { ...cur };
          for (const kind of KINDS) {
            const incoming = res.changes.filter((c) => c.kind === kind).map((c) => c.record);
            if (incoming.length) (next as any)[kind] = mergeRecords(cur[kind] as Rec[], incoming);
          }
          return next;
        });
      setMeta({ cursor: res.cursor, lastPush: started, lastSyncAt: Date.now() });
      return true;
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 401) setAccount(null); // session expired or revoked; local data stays
      setMeta((x) => ({ ...x, error: err.message }));
      return false;
    } finally {
      setSyncing(false);
    }
  }, []);

  // Sync shortly after changes, every minute, and when the browser comes back online.
  useEffect(() => {
    if (!account || !loaded) return;
    const t = setTimeout(sync, 1500);
    return () => clearTimeout(t);
  }, [data, account, loaded, sync]);
  useEffect(() => {
    if (!account) return;
    const i = setInterval(sync, 60000);
    const g = globalThis as any;
    g.addEventListener?.('online', sync);
    return () => { clearInterval(i); g.removeEventListener?.('online', sync); };
  }, [account, sync]);

  const signIn = useCallback(async (mode: 'login' | 'register', email: string, password: string) => {
    const r = await api<Account>(`/auth/${mode}`, { body: { email, password } });
    // Push everything recorded on this device into the account, then pull what the account has.
    setMeta(EMPTY_META);
    ref.current.meta = EMPTY_META;
    ref.current.account = r;
    setAccount(r);
    await sync();
  }, [sync]);

  const wipeLocal = useCallback(() => {
    setData(EMPTY); setActiveState(null); setMeta(EMPTY_META); setAccount(null);
  }, []);

  /** Signing out removes synced data from this device, but only after a successful final sync (unless forced). */
  const signOut = useCallback(async (force = false) => {
    const acc = ref.current.account;
    if (!acc) return true;
    if (!force && !(await sync())) return false;
    api('/auth/logout', { body: {}, token: acc.token }).catch(() => {});
    const keepActive = active;
    wipeLocal();
    setActiveState(keepActive);
    return true;
  }, [sync, wipeLocal, active]);

  const deleteAccount = useCallback(async () => {
    const acc = ref.current.account;
    if (acc) await api('/account', { method: 'DELETE', token: acc.token });
    wipeLocal();
  }, [wipeLocal]);

  const startWorkout = useCallback((tpl?: Template) => {
    const w = newWorkout(Date.now(), tpl, ref.current.data.workouts);
    setActiveState(w);
    return w;
  }, []);

  const finishActive = useCallback(() => {
    if (!active) return;
    upsert('workouts', finishWorkout(active, Date.now()));
    setActiveState(null);
  }, [active, upsert]);

  const exercises = useMemo(() => [...BUILTIN, ...alive(data.exercises)].sort((a, b) => a.name.localeCompare(b.name)), [data.exercises]);
  const exerciseName = useMemo(() => {
    const m: Record<string, string> = {};
    for (const e of [...BUILTIN, ...data.exercises]) if ('name' in e) m[e.id] = e.name;
    return (id: string) => m[id] ?? 'Unknown exercise';
  }, [data.exercises]);

  return {
    loaded, data, active, account, meta, syncing,
    exercises, exerciseName,
    templates: useMemo(() => alive(data.templates).sort((a, b) => a.name.localeCompare(b.name)), [data.templates]),
    workouts: useMemo(() => alive(data.workouts).filter((w) => w.endedAt).sort((a, b) => b.startedAt - a.startedAt), [data.workouts]),
    bodyweights: useMemo(() => alive(data.bodyweights).sort((a, b) => a.date.localeCompare(b.date)), [data.bodyweights]),
    unit: (data.settings.find((s) => s.id === 'settings') ?? EMPTY.settings[0]).unit,
    setUnit: (unit: Unit) => upsert('settings', { ...(data.settings.find((s) => s.id === 'settings') ?? EMPTY.settings[0]), unit, deleted: false }),
    upsert, remove, sync, signIn, signOut, deleteAccount, wipeLocal,
    setActive: setActiveState, startWorkout, finishActive,
  };
}

export type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const s = useStoreValue();
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}
export const useStore = () => useContext(Ctx)!;
