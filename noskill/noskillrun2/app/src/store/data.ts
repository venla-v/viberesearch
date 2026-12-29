import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { uid } from '../core/ids';
import { emptyMeta, key, markAllDirty, SETTINGS_ID, tombstone } from '../core/sync';
import type { DataState, SyncMetaState } from '../core/sync';
import type { BodyweightEntry, Exercise, MuscleGroup, RecordKind, Session, Settings, Template } from '../core/types';
import { deviceStorage } from './storage';

export interface AuthState {
  token: string;
  user: { id: string; email: string; provider: string };
  expired?: boolean;
}

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', theme: 'system', restTimerSec: 90, updatedAt: 0 };

interface Store extends DataState {
  syncMeta: SyncMetaState;
  auth: AuthState | null;
  setSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): void;
  addCustomExercise(name: string, muscleGroup: MuscleGroup, equipment?: string): string;
  deleteCustomExercise(id: string): void;
  saveTemplate(t: Template): void;
  deleteTemplate(id: string): void;
  saveSession(s: Session): void;
  deleteSession(id: string): void;
  logBodyweight(date: string, weightKg: number): void;
  deleteBodyweight(id: string): void;
  setAuth(auth: AuthState | null, opts?: { uploadLocalData?: boolean }): void;
  replaceData(state: DataState, meta: SyncMetaState): void;
  wipeAll(): void;
}

/** Monotonic timestamps so a quick second edit always counts as newer. */
let lastStamp = 0;
export function stamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

const emptyData = (): DataState => ({ exercises: {}, templates: {}, sessions: {}, bodyweights: {}, settings: { ...DEFAULT_SETTINGS } });

export const useData = create<Store>()(
  persist(
    (set, get) => {
      const dirty = (kind: RecordKind, id: string): SyncMetaState => {
        const meta = get().syncMeta;
        return { ...meta, dirty: { ...meta.dirty, [key(kind, id)]: true } };
      };
      return {
        ...emptyData(),
        syncMeta: emptyMeta(),
        auth: null,

        setSettings(patch) {
          set({ settings: { ...get().settings, ...patch, updatedAt: stamp() }, syncMeta: dirty('settings', SETTINGS_ID) });
        },

        addCustomExercise(name, muscleGroup, equipment) {
          const id = uid();
          const ex: Exercise = { id, name: name.trim(), muscleGroup, equipment: equipment?.trim() || undefined, builtIn: false, updatedAt: stamp() };
          set({ exercises: { ...get().exercises, [id]: ex }, syncMeta: dirty('exercise', id) });
          return id;
        },
        deleteCustomExercise(id) {
          const ex = get().exercises[id];
          if (!ex) return;
          set({ exercises: { ...get().exercises, [id]: tombstone('exercise', ex, stamp()) }, syncMeta: dirty('exercise', id) });
        },

        saveTemplate(t) {
          set({ templates: { ...get().templates, [t.id]: { ...t, updatedAt: stamp() } }, syncMeta: dirty('template', t.id) });
        },
        deleteTemplate(id) {
          const t = get().templates[id];
          if (!t) return;
          // TR-10: sessions keep their own copy of exercises, so nothing else changes.
          set({ templates: { ...get().templates, [id]: tombstone('template', t, stamp()) }, syncMeta: dirty('template', id) });
        },

        saveSession(s) {
          set({ sessions: { ...get().sessions, [s.id]: { ...s, updatedAt: stamp() } }, syncMeta: dirty('session', s.id) });
        },
        deleteSession(id) {
          const s = get().sessions[id];
          if (!s) return;
          set({ sessions: { ...get().sessions, [id]: tombstone('session', s, stamp()) }, syncMeta: dirty('session', id) });
        },

        logBodyweight(date, weightKg) {
          // One entry per day: logging again on the same date replaces the value.
          const existing = Object.values(get().bodyweights).find((b) => !b.deleted && b.date === date);
          const id = existing?.id ?? uid();
          const entry: BodyweightEntry = { id, date, weightKg, updatedAt: stamp() };
          set({ bodyweights: { ...get().bodyweights, [id]: entry }, syncMeta: dirty('bodyweight', id) });
        },
        deleteBodyweight(id) {
          const b = get().bodyweights[id];
          if (!b) return;
          set({ bodyweights: { ...get().bodyweights, [id]: tombstone('bodyweight', b, stamp()) }, syncMeta: dirty('bodyweight', id) });
        },

        setAuth(auth, opts) {
          if (auth && opts?.uploadLocalData) set({ auth, syncMeta: markAllDirty(get()) });
          else set({ auth });
        },
        replaceData(state, meta) {
          set({ ...state, syncMeta: meta });
        },
        wipeAll() {
          set({ ...emptyData(), syncMeta: emptyMeta(), auth: null });
        },
      };
    },
    {
      name: 'workout-data-v1',
      storage: deviceStorage,
      version: 1,
      partialize: (s) => ({
        exercises: s.exercises,
        templates: s.templates,
        sessions: s.sessions,
        bodyweights: s.bodyweights,
        settings: s.settings,
        syncMeta: s.syncMeta,
        auth: s.auth,
      }),
    },
  ),
);

export function dataSnapshot(): DataState {
  const s = useData.getState();
  return { exercises: s.exercises, templates: s.templates, sessions: s.sessions, bodyweights: s.bodyweights, settings: s.settings };
}
