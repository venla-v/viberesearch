import { z } from 'zod';
import { ENTITIES, ENTITY_TYPES, type EntityType } from './entities';

/**
 * Sync protocol (TR-3, NFR-12, NFR-14).
 *
 * - Every record has a client-generated UUID, a client `updatedAt` timestamp and a `deleted` tombstone flag.
 * - The server assigns a per-user, monotonically increasing `version` to every accepted write.
 * - A client pushes its dirty records with the `baseVersion` it last saw, then pulls everything with
 *   version > cursor.
 * - If the server's record changed since `baseVersion`, that's a conflict. The newer `updatedAt` wins
 *   (ties: higher deviceId). The losing version is archived server-side, never silently dropped, and
 *   included in the user's data export.
 */
export const MAX_PUSH = 500;
export const PULL_PAGE = 500;

export const pushChangeSchema = z.object({
  type: z.enum(ENTITY_TYPES),
  id: z.string().min(1).max(64),
  updatedAt: z.number().int().min(0),
  deleted: z.boolean(),
  baseVersion: z.number().int().min(0),
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type PushChange = z.infer<typeof pushChangeSchema>;

export const syncRequestSchema = z.object({
  deviceId: z.string().min(1).max(64),
  cursor: z.number().int().min(0),
  changes: z.array(pushChangeSchema).max(MAX_PUSH),
});
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export interface ServerRecord {
  type: EntityType;
  id: string;
  version: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
}

export interface SyncResponse {
  /** Changes that were stored, with their new server versions. */
  accepted: Array<{ type: EntityType; id: string; version: number }>;
  /** Changes that lost a conflict; `record` is the winning server record the client must apply. */
  rejected: Array<{ type: EntityType; id: string; record: ServerRecord }>;
  /** Changes that failed validation; they stay dirty on the device and are reported. */
  invalid: Array<{ type: EntityType; id: string; error: string }>;
  changes: ServerRecord[];
  cursor: number;
  hasMore: boolean;
  /** The server lost data newer than the client's cursor (backup restore): re-push everything. */
  resync?: boolean;
}

/** Validates a record's data against its entity schema. Tombstones carry no data. */
export function validateChange(change: PushChange): { ok: true; data: Record<string, unknown> | null } | { ok: false; error: string } {
  if (change.deleted) return { ok: true, data: null };
  if (!change.data) return { ok: false, error: 'missing data' };
  const parsed = ENTITIES[change.type].schema.safeParse(change.data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, data: parsed.data };
}

/** Deterministic conflict rule shared by client and server. True if `a` wins over `b`. */
export function wins(a: { updatedAt: number; deviceId: string }, b: { updatedAt: number; deviceId: string }): boolean {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  return a.deviceId > b.deviceId;
}
