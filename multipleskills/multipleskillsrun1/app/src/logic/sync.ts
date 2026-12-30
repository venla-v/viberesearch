import type { Rec } from './types';

/** Per-record last-write-wins merge; tombstones are records too, so deletions propagate. */
export function mergeRecords<T extends Rec>(local: T[], remote: T[]): T[] {
  const m = new Map(local.map((r) => [r.id, r]));
  for (const r of remote) {
    const l = m.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) m.set(r.id, r);
  }
  return [...m.values()];
}
