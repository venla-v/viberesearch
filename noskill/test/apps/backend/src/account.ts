import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HttpError, requireAuth, type Auth } from './auth';
import type { Context } from './context';
import { verifyPassword } from './crypto';
import { rowToRecord } from './sync';

export function registerAccountRoutes(app: FastifyInstance, ctx: Context, auth: Auth): void {
  app.get('/v1/me', async (req) => {
    const { userId } = await requireAuth(auth, req);
    const [u] = await ctx.db.query<{ email: string | null; created_at: Date; has_password: boolean; apple: boolean; google: boolean }>(
      `SELECT email, created_at, password_hash IS NOT NULL AS has_password, apple_sub IS NOT NULL AS apple,
         google_sub IS NOT NULL AS google FROM users WHERE id = $1`,
      [userId],
    );
    if (!u) throw new HttpError(404, 'not_found');
    return { id: userId, email: u.email, createdAt: u.created_at, hasPassword: u.has_password, providers: { apple: u.apple, google: u.google } };
  });

  /** GDPR access/portability request (NFR-24): everything stored about the user, decrypted. */
  app.get('/v1/me/export', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const { userId } = await requireAuth(auth, req);
    const [user] = await ctx.db.query(
      `SELECT id, email, created_at, consent_at, password_changed_at, apple_sub IS NOT NULL AS apple_linked,
         google_sub IS NOT NULL AS google_linked FROM users WHERE id = $1`,
      [userId],
    );
    const rows = await ctx.db.query<Parameters<typeof rowToRecord>[2]>(
      'SELECT type, id, version, updated_at, deleted, device_id, data FROM records WHERE user_id = $1 AND deleted = false ORDER BY type, updated_at',
      [userId],
    );
    const records: Record<string, unknown[]> = {};
    for (const r of rows) {
      const rec = rowToRecord(ctx, userId, r);
      (records[rec.type] ??= []).push({ id: rec.id, updatedAt: new Date(rec.updatedAt).toISOString(), ...rec.data });
    }
    const conflicts = (
      await ctx.db.query<{ type: string; record_id: string; device_id: string; updated_at: string; deleted: boolean; data: Uint8Array | null; created_at: Date }>(
        'SELECT type, record_id, device_id, updated_at, deleted, data, created_at FROM sync_conflicts WHERE user_id = $1 ORDER BY created_at',
        [userId],
      )
    ).map((c) => ({
      type: c.type,
      id: c.record_id,
      archivedAt: c.created_at,
      deleted: c.deleted,
      data: c.data ? ctx.cipher.decrypt(c.data, `${userId}:${c.type}:${c.record_id}`) : null,
    }));
    const sessions = await ctx.db.query(
      'SELECT created_at, last_used_at, revoked_at, user_agent FROM sessions WHERE user_id = $1 ORDER BY created_at',
      [userId],
    );
    reply.header('content-disposition', 'attachment; filename="gym-log-export.json"');
    return { exportedAt: new Date().toISOString(), user, records, conflicts, sessions };
  });

  /** FR-35, TR-9: deletes the account and all associated data (cascades to every table). */
  app.delete('/v1/me', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const { userId } = await requireAuth(auth, req);
    const body = z.object({ password: z.string().max(128).optional() }).parse(req.body ?? {});
    const [u] = await ctx.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (u?.password_hash && !(await verifyPassword(body.password ?? '', u.password_hash))) {
      throw new HttpError(401, 'invalid_credentials');
    }
    await ctx.db.query('DELETE FROM users WHERE id = $1', [userId]);
    req.log.info({ event: 'account_deleted' }, 'account deleted');
    reply.code(204);
  });
}
