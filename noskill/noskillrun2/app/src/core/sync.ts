import type { BodyweightEntry, Exercise, RecordKind, Session, Settings, Template } from './types';

export interface DataState {
  exercises: Record<string, Exercise>;
  templates: Record<string, Template>;
  sessions: Record<string, Session>;
  bodyweights: Record<string, BodyweightEntry>;
  settings: Settings;
}

export interface SyncMetaState {
  /** Server sequence number of the last change pulled. */
  cursor: number;
  /** Records changed locally and not yet accepted by the server, keyed "kind:id". */
  dirty: Record<string, true>;
  /** updatedAt of the version last seen from / accepted by the server, keyed "kind:id". */
  base: Record<string, number>;
}

export interface Change {
  kind: RecordKind;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
  baseUpdatedAt?: number | null;
}

export const SETTINGS_ID = 'settings';

const COLLECTION: Record<Exclude<RecordKind, 'settings'>, 'exercises' | 'templates' | 'sessions' | 'bodyweights'> = {
  exercise: 'exercises',
  template: 'templates',
  session: 'sessions',
  bodyweight: 'bodyweights',
};

export const key = (kind: RecordKind, id: string) => `${kind}:${id}`;

export function parseKey(k: string): { kind: RecordKind; id: string } {
  const i = k.indexOf(':');
  return { kind: k.slice(0, i) as RecordKind, id: k.slice(i + 1) };
}

export function getRecord(state: DataState, kind: RecordKind, id: string): { updatedAt: number; deleted?: boolean } | undefined {
  if (kind === 'settings') return state.settings;
  return state[COLLECTION[kind]][id];
}

export function emptyMeta(): SyncMetaState {
  return { cursor: 0, dirty: {}, base: {} };
}

/** Changes to push: every dirty record, with the server version it was based on. */
export function collectChanges(state: DataState, meta: SyncMetaState): Change[] {
  const out: Change[] = [];
  for (const k of Object.keys(meta.dirty)) {
    const { kind, id } = parseKey(k);
    const rec = getRecord(state, kind, id);
    if (!rec) continue;
    out.push({ kind, id, updatedAt: rec.updatedAt, deleted: !!rec.deleted, data: rec, baseUpdatedAt: meta.base[k] ?? null });
  }
  return out;
}

/** Marks every local record dirty, e.g. after signing in, so data created without an account is uploaded. */
export function markAllDirty(state: DataState): SyncMetaState {
  const dirty: Record<string, true> = { [key('settings', SETTINGS_ID)]: true };
  for (const [kind, coll] of Object.entries(COLLECTION) as [Exclude<RecordKind, 'settings'>, keyof DataState][]) {
    for (const id of Object.keys(state[coll] as Record<string, unknown>)) dirty[key(kind, id)] = true;
  }
  return { cursor: 0, dirty, base: {} };
}

export interface ServerResponse {
  cursor: number;
  more: boolean;
  changes: Change[];
  results: { kind: RecordKind; id: string; accepted: boolean }[];
}

/**
 * Applies a sync response.
 * - Pushed records the server accepted are no longer dirty, unless edited again during the request.
 * - Pulled records replace local copies, except a local copy that was edited after the server version
 *   (it stays dirty and is pushed on the next sync).
 */
export function applySyncResponse(
  state: DataState,
  meta: SyncMetaState,
  pushed: Change[],
  res: ServerResponse,
): { state: DataState; meta: SyncMetaState } {
  const next: DataState = {
    exercises: { ...state.exercises },
    templates: { ...state.templates },
    sessions: { ...state.sessions },
    bodyweights: { ...state.bodyweights },
    settings: state.settings,
  };
  const dirty = { ...meta.dirty };
  const base = { ...meta.base };
  const pushedAt = new Map(pushed.map((c) => [key(c.kind, c.id), c.updatedAt]));

  for (const r of res.results) {
    const k = key(r.kind, r.id);
    const local = getRecord(state, r.kind, r.id);
    if (r.accepted && local && local.updatedAt === pushedAt.get(k)) {
      delete dirty[k];
      base[k] = local.updatedAt;
    }
  }

  for (const c of res.changes) {
    const k = key(c.kind, c.id);
    const local = getRecord(next, c.kind, c.id);
    if (dirty[k] && local && local.updatedAt > c.updatedAt) continue;
    if (local && local.updatedAt === c.updatedAt && !dirty[k]) {
      base[k] = c.updatedAt;
      continue;
    }
    const record = { ...((c.data as object | null) ?? {}), id: c.id, updatedAt: c.updatedAt, deleted: c.deleted };
    if (c.kind === 'settings') {
      if (!c.deleted) next.settings = { ...state.settings, ...(record as unknown as Settings) };
    } else {
      (next[COLLECTION[c.kind]] as Record<string, unknown>)[c.id] = record;
    }
    delete dirty[k];
    base[k] = c.updatedAt;
  }

  return { state: next, meta: { cursor: res.cursor, dirty, base } };
}

/** Tombstone for a deleted record: keeps only what other records still need. */
export function tombstone<T extends { id: string }>(kind: RecordKind, rec: T, now: number): T {
  if (kind === 'exercise') return { ...rec, deleted: true, updatedAt: now };
  return { id: rec.id, deleted: true, updatedAt: now } as unknown as T;
}
