import type { Data } from '../types';

export type Change = { kind: string; id: string; updatedAt: number; deleted?: boolean; data: Record<string, unknown> };
const LIST_KINDS = ['exercises', 'templates', 'sessions', 'bodyweights'] as const;

/** Records edited locally after `since` (ms), in the server's change format. */
export function localChanges(data: Data, since: number): Change[] {
  const out: Change[] = LIST_KINDS.flatMap((kind) =>
    (data[kind] as { id: string; updatedAt: number; deleted?: boolean }[])
      .filter((r) => r.updatedAt > since)
      .map((r) => ({ kind, id: r.id, updatedAt: r.updatedAt, deleted: !!r.deleted, data: r as Record<string, unknown> })),
  );
  if (data.settings.updatedAt > since) out.push({ kind: 'settings', id: 'settings', updatedAt: data.settings.updatedAt, data: data.settings });
  return out;
}

/** NFR-14: apply remote changes with per-record last-write-wins; the server applies the same rule, so devices converge. */
export function mergeRemote(data: Data, changes: Change[]): Data {
  const next: Data = { ...data };
  for (const c of changes) {
    if (c.kind === 'settings') {
      if (c.updatedAt > next.settings.updatedAt) next.settings = { ...next.settings, ...c.data, id: 'settings', updatedAt: c.updatedAt };
      continue;
    }
    if (!(LIST_KINDS as readonly string[]).includes(c.kind)) continue;
    const kind = c.kind as (typeof LIST_KINDS)[number];
    const list = next[kind] as { id: string; updatedAt: number }[];
    const local = list.find((r) => r.id === c.id);
    if (local && local.updatedAt >= c.updatedAt) continue;
    const rec = { ...c.data, id: c.id, updatedAt: c.updatedAt, deleted: !!c.deleted };
    (next as Record<string, unknown>)[kind] = local ? list.map((r) => (r.id === c.id ? rec : r)) : [...list, rec];
  }
  return next;
}
