/**
 * Sync conflict rules (NFR-14). Pure, so it can be unit tested and replaced.
 *
 * Every record carries the server revision the client last saw (baseRev).
 * - If nobody else changed the record since then, the incoming version wins.
 * - If someone else did (a conflict):
 *   - an edit beats a delete, in either direction, so no edit is lost;
 *   - for workouts and templates, both versions are kept: the server copy stays
 *     and the incoming one is saved as a new "conflict copy" record;
 *   - for small records (exercises, bodyweight entries, settings) the newer
 *     updatedAt wins (last writer wins).
 */
export const COLLECTIONS = ['exercises', 'templates', 'workouts', 'bodyweights', 'settings'] as const;
export type Collection = (typeof COLLECTIONS)[number];
const COPY_ON_CONFLICT: ReadonlySet<string> = new Set(['templates', 'workouts']);

export interface StoredRecord {
  rev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
}

export interface IncomingRecord {
  collection: Collection;
  id: string;
  baseRev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
}

export type MergeDecision =
  | { action: 'write' }
  | { action: 'skip' }
  | { action: 'copy'; data: Record<string, unknown> };

const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function decideMerge(existing: StoredRecord | undefined, incoming: IncomingRecord): MergeDecision {
  if (!existing || existing.rev <= incoming.baseRev) return { action: 'write' };
  // Conflict: the server copy changed since the client last synced this record.
  if (existing.deleted && incoming.deleted) return { action: 'skip' };
  if (incoming.deleted) return { action: 'skip' }; // server edit beats client delete
  if (existing.deleted) return { action: 'write' }; // client edit beats server delete
  if (sameData(existing.data, incoming.data)) return { action: 'skip' };
  if (COPY_ON_CONFLICT.has(incoming.collection) && incoming.data) {
    const name = typeof incoming.data.name === 'string' ? incoming.data.name : '';
    return { action: 'copy', data: { ...incoming.data, name: `${name} (conflict copy)`.trim() } };
  }
  return incoming.updatedAt > existing.updatedAt ? { action: 'write' } : { action: 'skip' };
}
