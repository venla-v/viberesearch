import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorage } from './storage';
import { dirtyKey, type DirtyMap } from '@/core/sync';
import {
  emptyData,
  SETTINGS_ID,
  type CollectionName,
  type CollectionTypes,
  type DataState,
  type ID,
  type Settings,
} from '@/core/types';

export const DEFAULT_SETTINGS: Omit<Settings, 'id' | 'createdAt' | 'updatedAt'> = {
  unit: 'kg',
  restTimerEnabled: false,
  restTimerSeconds: 90,
};

export interface SyncInfo {
  cursor: number;
  lastSyncAt?: number;
  /** Email of the signed-in account (the token itself is kept in secure storage). */
  accountEmail?: string;
}

interface DataStore {
  data: DataState;
  dirty: DirtyMap;
  sync: SyncInfo;
  /** Insert or replace a record; marks it dirty for sync. */
  put<C extends CollectionName>(collection: C, record: CollectionTypes[C]): void;
  /** Soft-delete (tombstone) so the deletion syncs. */
  remove(collection: CollectionName, id: ID): void;
  /** Restore a soft-deleted record (undo). */
  restore(collection: CollectionName, id: ID): void;
  updateSettings(patch: Partial<Settings>): void;
  /** Replace data after sync. */
  replaceFromSync(data: DataState, dirty: DirtyMap, sync: Partial<SyncInfo>): void;
  setSyncInfo(sync: Partial<SyncInfo>): void;
  setDirty(dirty: DirtyMap): void;
  /** Wipes everything on this device. */
  resetAll(): void;
}

export const useDataStore = create<DataStore>()(
  persist(
    (set, get) => ({
      data: emptyData(),
      dirty: {},
      sync: { cursor: 0 },
      put: (collection, record) =>
        set((st) => ({
          data: { ...st.data, [collection]: { ...st.data[collection], [record.id]: record } },
          dirty: { ...st.dirty, [dirtyKey(collection, record.id)]: true },
        })),
      remove: (collection, id) => {
        const rec = get().data[collection][id];
        if (!rec) return;
        get().put(collection, { ...rec, deleted: true, updatedAt: Date.now() } as never);
      },
      restore: (collection, id) => {
        const rec = get().data[collection][id];
        if (!rec) return;
        get().put(collection, { ...rec, deleted: undefined, updatedAt: Date.now() } as never);
      },
      updateSettings: (patch) => {
        const now = Date.now();
        const current = get().data.settings[SETTINGS_ID];
        const next: Settings = {
          ...DEFAULT_SETTINGS,
          ...current,
          ...patch,
          id: SETTINGS_ID,
          createdAt: current?.createdAt ?? now,
          deleted: undefined,
          updatedAt: now,
        };
        get().put('settings', next);
      },
      replaceFromSync: (data, dirty, sync) => set((st) => ({ data, dirty, sync: { ...st.sync, ...sync } })),
      setSyncInfo: (sync) => set((st) => ({ sync: { ...st.sync, ...sync } })),
      setDirty: (dirty) => set({ dirty }),
      resetAll: () => set({ data: emptyData(), dirty: {}, sync: { cursor: 0 } }),
    }),
    { name: 'gymlog-data-v1', storage: persistStorage, version: 1 },
  ),
);

export function useSettings(): Settings {
  const s = useDataStore((st) => st.data.settings[SETTINGS_ID]);
  return s && !s.deleted ? { ...DEFAULT_SETTINGS, ...s } : { ...DEFAULT_SETTINGS, id: SETTINGS_ID, createdAt: 0, updatedAt: 0 };
}

export function getSettings(): Settings {
  const s = useDataStore.getState().data.settings[SETTINGS_ID];
  return s ? { ...DEFAULT_SETTINGS, ...s } : { ...DEFAULT_SETTINGS, id: SETTINGS_ID, createdAt: 0, updatedAt: 0 };
}
