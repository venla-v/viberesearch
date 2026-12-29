/**
 * Server-side conflict resolution for sync (NFR-14). Pure functions; unit tested.
 *
 * Rules, applied per record:
 * 1. New record → stored.
 * 2. Client's base version equals the server version → client edit stored.
 * 3. Same version re-sent (retry) → no-op.
 * 4. Otherwise it is a conflict (the record changed on another device):
 *    - the version with the later `updatedAt` wins (ties: lexicographically
 *      larger JSON wins, so every server picks the same winner);
 *    - for workouts where both versions are live and differ, the losing
 *      version is kept as a separate "conflict copy" workout so no logged
 *      training is silently lost;
 *    - for other kinds (templates, exercises, bodyweight, settings) the
 *      later edit wins.
 */

export const KINDS = ['exercise', 'template', 'workout', 'bodyweight', 'settings'] as const;
export type Kind = (typeof KINDS)[number];

export interface Rec {
  kind: Kind;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  data: Record<string, unknown>;
}

export interface Incoming extends Rec {
  baseUpdatedAt: number | null;
}

export interface Resolution {
  /** Record to store (null = keep the existing one unchanged). */
  store: Rec | null;
  /** Additional records to create (conflict copies). */
  extra: Rec[];
  conflict: boolean;
}

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

function content(r: Rec): string {
  const { updatedAt: _u, deletedAt: _d, syncedAt: _s, ...rest } = r.data as Record<string, unknown>;
  return stableJson({ data: rest, deleted: r.deletedAt != null });
}

export function sameContent(a: Rec, b: Rec): boolean {
  return content(a) === content(b);
}

export function conflictCopyId(id: string, updatedAt: number): string {
  return `${id}~conflict~${updatedAt}`;
}

export function resolve(existing: Rec | null, incoming: Incoming): Resolution {
  const inc: Rec = {
    kind: incoming.kind,
    id: incoming.id,
    updatedAt: incoming.updatedAt,
    deletedAt: incoming.deletedAt,
    data: incoming.data,
  };
  if (!existing) return { store: inc, extra: [], conflict: false };
  if (existing.updatedAt === incoming.updatedAt && sameContent(existing, inc)) {
    return { store: null, extra: [], conflict: false };
  }
  if (incoming.baseUpdatedAt != null && incoming.baseUpdatedAt === existing.updatedAt) {
    return { store: inc, extra: [], conflict: false };
  }
  // Conflict.
  if (sameContent(existing, inc)) {
    // Same content edited on two devices: keep the later timestamp, nothing to lose.
    return { store: inc.updatedAt > existing.updatedAt ? inc : null, extra: [], conflict: false };
  }
  const incomingWins =
    inc.updatedAt > existing.updatedAt ||
    (inc.updatedAt === existing.updatedAt && content(inc) > content(existing));
  const winner = incomingWins ? inc : existing;
  const loser = incomingWins ? existing : inc;
  const extra: Rec[] = [];
  if (inc.kind === 'workout' && winner.deletedAt == null && loser.deletedAt == null) {
    const copyId = conflictCopyId(loser.id, loser.updatedAt);
    extra.push({
      kind: 'workout',
      id: copyId,
      updatedAt: loser.updatedAt,
      deletedAt: null,
      data: {
        ...loser.data,
        id: copyId,
        name: `${String(loser.data.name ?? 'Workout')} (conflict copy)`,
      },
    });
  }
  return { store: incomingWins ? inc : null, extra, conflict: true };
}

/** Validate an incoming wire record; returns an error message or null. */
export function validateIncoming(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'record must be an object';
  const o = r as Record<string, unknown>;
  if (!KINDS.includes(o.kind as Kind)) return 'invalid kind';
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 200) return 'invalid id';
  if (typeof o.updatedAt !== 'number' || !Number.isFinite(o.updatedAt)) return 'invalid updatedAt';
  if (o.deletedAt != null && (typeof o.deletedAt !== 'number' || !Number.isFinite(o.deletedAt))) return 'invalid deletedAt';
  if (o.baseUpdatedAt != null && typeof o.baseUpdatedAt !== 'number') return 'invalid baseUpdatedAt';
  if (!o.data || typeof o.data !== 'object' || Array.isArray(o.data)) return 'invalid data';
  return null;
}
