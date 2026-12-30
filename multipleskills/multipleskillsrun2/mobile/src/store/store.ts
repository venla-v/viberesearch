import { create } from 'zustand';
import { api, ApiError, type User } from '@/api/client';
import { applySyncResult, deleteRecord, emptyData, markAllForUpload, pendingChanges, putRecord, type DataState } from '@/core/data';
import { BUILT_IN_EXERCISES } from '@/core/exerciseLibrary';
import { newId } from '@/core/ids';
import { sampleHistory } from '@/core/sampleData';
import { toDateKey } from '@/core/stats';
import type { BodyweightEntry, Equipment, Exercise, MuscleGroup, Settings, Template, Workout } from '@/core/types';
import { finishWorkout, startEmptyWorkout, startFromTemplate } from '@/core/workout';
import { clearAll, loadPersisted, saveChanges, type Persisted } from './persistence';
import { tokenStorage } from './tokenStorage';

export interface Account {
  token: string;
  user: User;
  /** The server rejected the session (expired or revoked); the user must sign in again. */
  expired?: boolean;
}

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

interface AppState extends Persisted {
  hydrated: boolean;
  account: Account | null;
  sync: { status: SyncStatus; lastSyncAt?: number; error?: string };

  hydrate(): Promise<void>;
  updateSettings(patch: Partial<Omit<Settings, 'id' | 'updatedAt'>>): void;
  addCustomExercise(input: { name: string; muscleGroup: MuscleGroup; equipment: Equipment }): Exercise;
  saveTemplate(t: Template): void;
  deleteTemplate(id: string): void;
  duplicateTemplate(id: string, copyName: string): string | null;

  startWorkout(name: string, templateId?: string): Workout;
  updateActive(fn: (w: Workout, now: number) => Workout): void;
  finishActive(): string | null;
  discardActive(): void;
  saveWorkout(w: Workout): void;
  deleteWorkout(id: string): void;

  logBodyweight(date: string, weightKg: number): void;
  deleteBodyweight(id: string): void;

  startRest(seconds: number): void;
  adjustRest(deltaSeconds: number): void;
  stopRest(): void;

  signedIn(token: string, user: User): Promise<void>;
  signOut(): Promise<{ ok: boolean; unsynced: number }>;
  forgetLocalData(): Promise<void>;
  loadSampleData(): void;
  syncNow(): Promise<void>;
}

const now = () => Date.now();

export const useApp = create<AppState>()((set, get) => {
  const putData = (fn: (d: DataState) => DataState) => set((s) => ({ data: fn(s.data) }));

  return {
    hydrated: false,
    data: emptyData(),
    activeWorkout: null,
    restTimer: null,
    account: null,
    sync: { status: 'idle' },

    async hydrate() {
      const [persisted, rawAccount] = await Promise.all([loadPersisted(), tokenStorage.get()]);
      let account: Account | null = null;
      try {
        account = rawAccount ? JSON.parse(rawAccount) : null;
      } catch {
        account = null;
      }
      set({ ...persisted, account, hydrated: true });
    },

    updateSettings(patch) {
      putData((d) => putRecord(d, 'settings', { ...d.settings.settings, ...patch, updatedAt: now() }));
    },

    addCustomExercise({ name, muscleGroup, equipment }) {
      const ex: Exercise = { id: newId(), name: name.trim(), muscleGroup, equipment, builtIn: false, updatedAt: now() };
      putData((d) => putRecord(d, 'exercises', ex));
      return ex;
    },

    saveTemplate(t) {
      putData((d) => putRecord(d, 'templates', { ...t, name: t.name.trim(), updatedAt: now() }));
    },
    deleteTemplate(id) {
      // Past workouts keep their templateId but stay intact (TR-10).
      putData((d) => deleteRecord(d, 'templates', id));
    },
    duplicateTemplate(id, copyName) {
      const t = get().data.templates[id];
      if (!t) return null;
      const copy: Template = {
        ...t, id: newId(), name: copyName, createdAt: now(), updatedAt: now(),
        exercises: t.exercises.map((e) => ({ ...e, id: newId() })),
      };
      putData((d) => putRecord(d, 'templates', copy));
      return copy.id;
    },

    startWorkout(name, templateId) {
      const { data } = get();
      const history = Object.values(data.workouts);
      const t = templateId ? data.templates[templateId] : undefined;
      const w = t ? startFromTemplate(t, history, now()) : startEmptyWorkout(name, now());
      set({ activeWorkout: w });
      return w;
    },
    updateActive(fn) {
      const w = get().activeWorkout;
      if (w) set({ activeWorkout: fn(w, now()) });
    },
    finishActive() {
      const w = get().activeWorkout;
      if (!w) return null;
      const done = finishWorkout(w, now());
      set((s) => ({ activeWorkout: null, restTimer: null, data: putRecord(s.data, 'workouts', done) }));
      return done.id;
    },
    discardActive() {
      set({ activeWorkout: null, restTimer: null });
    },
    saveWorkout(w) {
      putData((d) => putRecord(d, 'workouts', { ...finishWorkout(w, now()), updatedAt: now() }));
    },
    deleteWorkout(id) {
      putData((d) => deleteRecord(d, 'workouts', id));
    },

    logBodyweight(date, weightKg) {
      // One entry per day: logging again on the same date replaces the value.
      const existing = Object.values(get().data.bodyweights).find((b) => b.date === date);
      const entry: BodyweightEntry = { id: existing?.id ?? newId(), date, weightKg, updatedAt: now() };
      putData((d) => putRecord(d, 'bodyweights', entry));
    },
    deleteBodyweight(id) {
      putData((d) => deleteRecord(d, 'bodyweights', id));
    },

    startRest(seconds) {
      set({ restTimer: { endsAt: now() + seconds * 1000, total: seconds } });
    },
    adjustRest(delta) {
      const r = get().restTimer;
      if (r) set({ restTimer: { endsAt: Math.max(now(), r.endsAt + delta * 1000), total: Math.max(1, r.total + delta) } });
    },
    stopRest() {
      set({ restTimer: null });
    },

    async signedIn(token, user) {
      const account: Account = { token, user };
      await tokenStorage.set(JSON.stringify(account));
      set((s) => ({
        account,
        // Data from no account (or another account) is uploaded to this account as new records.
        data: s.data.ownerId === user.id ? s.data : { ...markAllForUpload(s.data), ownerId: user.id },
      }));
      await get().syncNow();
    },

    async signOut() {
      const { account } = get();
      if (account && !account.expired) await get().syncNow();
      const unsynced = pendingChanges(get().data).length;
      if (account && !account.expired) await api.logout(account.token).catch(() => undefined);
      return { ok: true, unsynced };
    },

    async forgetLocalData() {
      await tokenStorage.remove();
      await clearAll();
      set({ data: emptyData(), activeWorkout: null, restTimer: null, account: null, sync: { status: 'idle' } });
    },

    loadSampleData() {
      const { workouts, bodyweights } = sampleHistory(now());
      putData((d) => {
        let next = d;
        for (const w of workouts) next = putRecord(next, 'workouts', w);
        for (const b of bodyweights) next = putRecord(next, 'bodyweights', b);
        return next;
      });
    },

    async syncNow() {
      const { account, sync } = get();
      if (!account || account.expired || sync.status === 'syncing') return;
      const sent = pendingChanges(get().data);
      set({ sync: { ...sync, status: 'syncing' } });
      try {
        const result = await api.sync(account.token, get().data.lastRev, sent.map(({ v: _v, ...c }) => c));
        set((s) => ({ data: applySyncResult(s.data, sent, result), sync: { status: 'idle', lastSyncAt: now() } }));
        // Anything edited while the request was in flight goes in the next round.
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          const expired = { ...account, expired: true };
          await tokenStorage.set(JSON.stringify(expired));
          set((s) => ({ account: expired, sync: { ...s.sync, status: 'error', error: 'session-expired' } }));
        } else if (e instanceof ApiError && e.status === 0) {
          set((s) => ({ sync: { ...s.sync, status: 'offline' } }));
        } else {
          set((s) => ({ sync: { ...s.sync, status: 'error', error: e instanceof Error ? e.message : String(e) } }));
        }
      }
    },
  };
});

// Write-through persistence: every change to a persisted slice is saved immediately.
useApp.subscribe((s, prev) => {
  if (!s.hydrated || !prev.hydrated) return;
  if (s.data !== prev.data || s.activeWorkout !== prev.activeWorkout || s.restTimer !== prev.restTimer) {
    saveChanges(s, prev);
  }
});

export const allExercises = (d: DataState): Exercise[] => [...BUILT_IN_EXERCISES, ...Object.values(d.exercises)];

const builtInById = new Map(BUILT_IN_EXERCISES.map((e) => [e.id, e]));
export const exerciseById = (d: DataState, id: string): Exercise | undefined => builtInById.get(id) ?? d.exercises[id];

export const todayKey = () => toDateKey(Date.now());
