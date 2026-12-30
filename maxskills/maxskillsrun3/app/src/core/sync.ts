import type { DataState, Synced } from './types';

export type Kind = 'exercises' | 'templates' | 'sessions' | 'bodyweight';
export const KINDS: Kind[] = ['exercises', 'templates', 'sessions', 'bodyweight'];

export type Changes = Partial<Record<Kind, Synced[]>> & { settings?: DataState['settings'] };

// Last write wins per record; deletions are tombstones so they win too when newer (NFR-14).
export function mergeById<T extends Synced>(local: T[], incoming: T[]): T[] {
  const map = new Map(local.map((r) => [r.id, r]));
  for (const r of incoming) {
    const cur = map.get(r.id);
    if (!cur || r.updatedAt >= cur.updatedAt) map.set(r.id, r);
  }
  return [...map.values()];
}

export function applyChanges(state: DataState, changes: Changes): DataState {
  const next = { ...state } as DataState;
  for (const k of KINDS) if (changes[k]?.length) (next as any)[k] = mergeById(state[k] as Synced[], changes[k]!);
  if (changes.settings && changes.settings.updatedAt > state.settings.updatedAt) next.settings = changes.settings;
  return next;
}

// Everything edited locally after the last successful push.
export function localChanges(state: DataState, since: number): Changes {
  const out: Changes = {};
  for (const k of KINDS) out[k] = (state[k] as Synced[]).filter((r) => r.updatedAt > since);
  if (state.settings.updatedAt > since) out.settings = state.settings;
  return out;
}
