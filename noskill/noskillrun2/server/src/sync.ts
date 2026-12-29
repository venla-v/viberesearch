import type { DB } from './db.ts';
import { nextSeq, tx } from './db.ts';
import { decrypt, encrypt } from './security.ts';

export const KINDS = ['exercise', 'template', 'session', 'bodyweight', 'settings'] as const;
export type Kind = (typeof KINDS)[number];

export interface ChangeIn {
  kind: Kind;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
  /** updatedAt of the version this device last saw from the server (null/undefined = new on this device). */
  baseUpdatedAt?: number | null;
}

export interface ChangeOut {
  kind: Kind;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
}

export interface SyncResult {
  cursor: number;
  more: boolean;
  changes: ChangeOut[];
  results: { kind: Kind; id: string; accepted: boolean }[];
  conflicts: number;
}

const MAX_DATA_BYTES = 256 * 1024;
export const MAX_CHANGES = 2000;
const PAGE = 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export class ValidationError extends Error {}

export function validateChanges(input: unknown): ChangeIn[] {
  if (!Array.isArray(input)) throw new ValidationError('changes must be an array');
  if (input.length > MAX_CHANGES) throw new ValidationError(`at most ${MAX_CHANGES} changes per request`);
  return input.map((c, i) => {
    if (!c || typeof c !== 'object') throw new ValidationError(`change ${i} is invalid`);
    const ch = c as Record<string, unknown>;
    if (!KINDS.includes(ch.kind as Kind)) throw new ValidationError(`change ${i}: unknown kind`);
    if (typeof ch.id !== 'string' || ch.id.length < 1 || ch.id.length > 64)
      throw new ValidationError(`change ${i}: invalid id`);
    if (typeof ch.updatedAt !== 'number' || !Number.isFinite(ch.updatedAt))
      throw new ValidationError(`change ${i}: invalid updatedAt`);
    const json = JSON.stringify(ch.data ?? null);
    if (json.length > MAX_DATA_BYTES) throw new ValidationError(`change ${i}: data too large`);
    return {
      kind: ch.kind as Kind,
      id: ch.id,
      updatedAt: Math.trunc(ch.updatedAt),
      deleted: ch.deleted === true,
      data: ch.data ?? null,
      baseUpdatedAt: typeof ch.baseUpdatedAt === 'number' ? ch.baseUpdatedAt : null,
    };
  });
}

/**
 * Applies pushed changes and returns everything changed since `cursor`.
 * Conflict rule (NFR-14): the version with the newest updatedAt wins (ties keep the server copy).
 * When the device edited a record that changed on the server since the device last saw it,
 * the losing version is archived in record_conflicts, so no data is silently discarded.
 */
export function sync(db: DB, key: Buffer, userId: string, cursor: number, changes: ChangeIn[], now = Date.now()): SyncResult {
  const results: SyncResult['results'] = [];
  let conflicts = 0;
  const getStmt = db.prepare('SELECT updated_at, deleted, data FROM records WHERE user_id = ? AND kind = ? AND id = ?');
  const upsert = db.prepare(`INSERT INTO records (user_id, kind, id, updated_at, deleted, data, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, kind, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted, data = excluded.data, seq = excluded.seq`);
  const archive = db.prepare(
    'INSERT INTO record_conflicts (user_id, kind, id, updated_at, deleted, data, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );

  tx(db, () => {
    for (const c of changes) {
      const updatedAt = Math.min(c.updatedAt, now + CLOCK_SKEW_MS);
      const existing = getStmt.get(userId, c.kind, c.id) as
        | { updated_at: number; deleted: number; data: string | null }
        | undefined;
      const encrypted = encrypt(key, JSON.stringify(c.data));
      if (!existing) {
        upsert.run(userId, c.kind, c.id, updatedAt, c.deleted ? 1 : 0, encrypted, nextSeq(db));
        results.push({ kind: c.kind, id: c.id, accepted: true });
        continue;
      }
      const concurrent = c.baseUpdatedAt !== existing.updated_at && existing.updated_at !== updatedAt;
      const incomingWins = updatedAt > existing.updated_at;
      if (concurrent) {
        conflicts++;
        // Archive the losing version.
        if (incomingWins) archive.run(userId, c.kind, c.id, existing.updated_at, existing.deleted, existing.data, now);
        else archive.run(userId, c.kind, c.id, updatedAt, c.deleted ? 1 : 0, encrypted, now);
      }
      if (incomingWins) {
        upsert.run(userId, c.kind, c.id, updatedAt, c.deleted ? 1 : 0, encrypted, nextSeq(db));
      }
      results.push({ kind: c.kind, id: c.id, accepted: incomingWins || existing.updated_at === updatedAt });
    }
  });

  const rows = db
    .prepare('SELECT kind, id, updated_at, deleted, data, seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?')
    .all(userId, cursor, PAGE + 1) as { kind: Kind; id: string; updated_at: number; deleted: number; data: string | null; seq: number }[];
  const more = rows.length > PAGE;
  const page = more ? rows.slice(0, PAGE) : rows;
  // Rejected pushes: always return the server's winning version so the device can catch up.
  const extra: typeof rows = [];
  for (const r of results) {
    if (r.accepted || page.some((p) => p.kind === r.kind && p.id === r.id)) continue;
    const row = db.prepare('SELECT kind, id, updated_at, deleted, data, seq FROM records WHERE user_id = ? AND kind = ? AND id = ?').get(userId, r.kind, r.id) as (typeof rows)[number] | undefined;
    if (row) extra.push(row);
  }
  return {
    cursor: page.length ? page[page.length - 1].seq : cursor,
    more,
    changes: [...page, ...extra].map((r) => ({
      kind: r.kind,
      id: r.id,
      updatedAt: r.updated_at,
      deleted: r.deleted === 1,
      data: r.data ? JSON.parse(decrypt(key, r.data)) : null,
    })),
    results,
    conflicts,
  };
}

export function exportUserRecords(db: DB, key: Buffer, userId: string) {
  const rows = db
    .prepare('SELECT kind, id, updated_at, deleted, data FROM records WHERE user_id = ? ORDER BY kind, updated_at')
    .all(userId) as { kind: Kind; id: string; updated_at: number; deleted: number; data: string | null }[];
  const conflictRows = db
    .prepare('SELECT kind, id, updated_at, deleted, data, archived_at FROM record_conflicts WHERE user_id = ?')
    .all(userId) as { kind: Kind; id: string; updated_at: number; deleted: number; data: string | null; archived_at: number }[];
  const dec = (d: string | null) => (d ? JSON.parse(decrypt(key, d)) : null);
  return {
    records: rows.map((r) => ({ kind: r.kind, id: r.id, updatedAt: r.updated_at, deleted: r.deleted === 1, data: dec(r.data) })),
    conflictArchive: conflictRows.map((r) => ({
      kind: r.kind,
      id: r.id,
      updatedAt: r.updated_at,
      deleted: r.deleted === 1,
      archivedAt: r.archived_at,
      data: dec(r.data),
    })),
  };
}
