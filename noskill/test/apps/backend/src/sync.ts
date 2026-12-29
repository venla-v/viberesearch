import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  PULL_PAGE,
  syncRequestSchema,
  validateChange,
  wins,
  type EntityType,
  type ServerRecord,
  type SyncResponse,
} from '@gym/core';
import { requireAuth, type Auth } from './auth';
import type { Context } from './context';
import type { Queryable } from './db';

interface RecordRow {
  type: EntityType;
  id: string;
  version: string | number | bigint;
  updated_at: string | number | bigint;
  deleted: boolean;
  device_id: string;
  data: Uint8Array | null;
}

const aad = (userId: string, type: string, id: string) => `${userId}:${type}:${id}`;

export function rowToRecord(ctx: Context, userId: string, r: RecordRow): ServerRecord {
  return {
    type: r.type,
    id: r.id,
    version: Number(r.version),
    updatedAt: Number(r.updated_at),
    deleted: r.deleted,
    data: r.data && !r.deleted ? (ctx.cipher.decrypt(r.data, aad(userId, r.type, r.id)) as Record<string, unknown>) : null,
  };
}

/** Push + pull in one transaction per user, serialised by locking the user row (NFR-12, NFR-14). */
export async function handleSync(ctx: Context, userId: string, body: unknown): Promise<SyncResponse> {
  const req = syncRequestSchema.parse(body);
  return ctx.db.tx(async (q: Queryable) => {
    const [u] = await q.query<{ sync_version: string }>('SELECT sync_version FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!u) throw new Error('user not found');
    let version = Number(u.sync_version);
    // A cursor ahead of the server means the server was restored from a backup (NFR-15):
    // send everything again and ask the client to re-push its data.
    const resync = req.cursor > version;
    const cursor = resync ? 0 : req.cursor;
    const response: SyncResponse = { accepted: [], rejected: [], invalid: [], changes: [], cursor, hasMore: false, resync };
    const acceptedVersions = new Set<number>();

    for (const change of req.changes) {
      const valid = validateChange(change);
      if (!valid.ok) {
        response.invalid.push({ type: change.type, id: change.id, error: valid.error });
        continue;
      }
      const [existing] = await q.query<RecordRow>(
        'SELECT type, id, version, updated_at, deleted, device_id, data FROM records WHERE user_id = $1 AND type = $2 AND id = $3',
        [userId, change.type, change.id],
      );
      const encrypted = valid.data ? ctx.cipher.encrypt(valid.data, aad(userId, change.type, change.id)) : null;
      if (existing && Number(existing.version) > change.baseVersion) {
        // Concurrent edit on another device: newest write wins, the loser is archived.
        const current = rowToRecord(ctx, userId, existing);
        const clientWins = wins(
          { updatedAt: change.updatedAt, deviceId: req.deviceId },
          { updatedAt: current.updatedAt, deviceId: existing.device_id },
        );
        const same = current.deleted === change.deleted && JSON.stringify(current.data) === JSON.stringify(valid.data);
        if (!same) {
          const loser = clientWins
            ? { device: existing.device_id, updatedAt: current.updatedAt, deleted: current.deleted, data: existing.data }
            : { device: req.deviceId, updatedAt: change.updatedAt, deleted: change.deleted, data: encrypted };
          await q.query(
            'INSERT INTO sync_conflicts (id, user_id, type, record_id, device_id, updated_at, deleted, data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
            [randomUUID(), userId, change.type, change.id, loser.device, loser.updatedAt, loser.deleted, loser.data],
          );
        }
        if (!clientWins) {
          response.rejected.push({ type: change.type, id: change.id, record: current });
          continue;
        }
      }
      version += 1;
      await q.query(
        `INSERT INTO records (user_id, type, id, version, updated_at, deleted, device_id, data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (user_id, type, id) DO UPDATE SET version = EXCLUDED.version, updated_at = EXCLUDED.updated_at,
           deleted = EXCLUDED.deleted, device_id = EXCLUDED.device_id, data = EXCLUDED.data`,
        [userId, change.type, change.id, version, change.updatedAt, change.deleted, req.deviceId, encrypted],
      );
      acceptedVersions.add(version);
      response.accepted.push({ type: change.type, id: change.id, version });
    }
    if (version !== Number(u.sync_version)) await q.query('UPDATE users SET sync_version = $2 WHERE id = $1', [userId, version]);

    const rows = await q.query<RecordRow>(
      `SELECT type, id, version, updated_at, deleted, device_id, data FROM records
       WHERE user_id = $1 AND version > $2 ORDER BY version LIMIT $3`,
      [userId, cursor, PULL_PAGE + 1],
    );
    response.hasMore = rows.length > PULL_PAGE;
    for (const r of rows.slice(0, PULL_PAGE)) {
      const v = Number(r.version);
      response.cursor = v;
      // Don't echo back what this request just stored.
      if (!acceptedVersions.has(v)) response.changes.push(rowToRecord(ctx, userId, r));
    }
    if (!response.hasMore) response.cursor = Math.max(response.cursor, version);
    return response;
  });
}

export function registerSyncRoutes(app: FastifyInstance, ctx: Context, auth: Auth): void {
  app.post('/v1/sync', { bodyLimit: 5 * 1024 * 1024 }, async (req) => {
    const { userId } = await requireAuth(auth, req);
    return handleSync(ctx, userId, req.body);
  });
}
