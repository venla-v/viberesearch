import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase, type Db } from '../src/db.ts';
import { MemoryMailer } from '../src/mailer.ts';
import { decrypt, encrypt, hashPassword, verifyPassword } from '../src/security.ts';

let server: Server;
let base: string;
let db: Db;
let clock = Date.UTC(2026, 0, 1);
const mailer = new MemoryMailer();
const config = loadConfig(
  { NODE_ENV: 'test' },
  { databasePath: ':memory:', encryptionKey: randomBytes(32), mockOAuth: true },
);

beforeAll(async () => {
  db = openDatabase(':memory:');
  const app = createApp({ db, config, mailer, now: () => clock });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  db.close();
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, body: json };
}

let n = 0;
async function register(password = 'correct horse') {
  const email = `user${++n}@example.com`;
  const r = await call('POST', '/api/auth/register', { email, password });
  expect(r.status).toBe(201);
  return { email, password, token: r.body.token as string, userId: r.body.user.id as string };
}

describe('security primitives', () => {
  it('hashes passwords with a salt and verifies them', async () => {
    const h1 = await hashPassword('secret123');
    const h2 = await hashPassword('secret123');
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('secret123');
    expect(await verifyPassword('secret123', h1)).toBe(true);
    expect(await verifyPassword('wrong', h1)).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
  });

  it('encrypts data with authenticated encryption', () => {
    const key = randomBytes(32);
    const ct = encrypt(key, '{"a":1}');
    expect(ct).not.toContain('"a"');
    expect(decrypt(key, ct)).toBe('{"a":1}');
    expect(() => decrypt(randomBytes(32), ct)).toThrow();
  });
});

describe('accounts (FR-31, FR-32, FR-35)', () => {
  it('registers, rejects duplicates and weak passwords', async () => {
    const u = await register();
    expect(
      (await call('POST', '/api/auth/register', { email: u.email.toUpperCase(), password: 'another pass' })).status,
    ).toBe(409);
    expect((await call('POST', '/api/auth/register', { email: 'new@example.com', password: 'short' })).body.error).toBe(
      'weak_password',
    );
    expect(
      (await call('POST', '/api/auth/register', { email: 'not-an-email', password: 'long enough' })).body.error,
    ).toBe('invalid_email');
  });

  it('signs in and out', async () => {
    const u = await register();
    const bad = await call('POST', '/api/auth/login', { email: u.email, password: 'wrong password' });
    expect(bad.status).toBe(401);
    const ok = await call('POST', '/api/auth/login', { email: u.email, password: u.password });
    expect(ok.status).toBe(200);
    expect((await call('GET', '/api/me', undefined, ok.body.token)).body.email).toBe(u.email);
    expect((await call('POST', '/api/auth/logout', {}, ok.body.token)).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, ok.body.token)).status).toBe(401);
    // The other session is unaffected.
    expect((await call('GET', '/api/me', undefined, u.token)).status).toBe(200);
  });

  it('does not store passwords or tokens in plain text', async () => {
    const u = await register('plain text check');
    const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get(u.email) as { password_hash: string };
    expect(row.password_hash).toMatch(/^scrypt\$/);
    const sessions = db.prepare('SELECT token_hash FROM sessions').all() as Array<{ token_hash: string }>;
    expect(sessions.some((s) => s.token_hash === u.token)).toBe(false);
  });

  it('resets a forgotten password, revoking existing sessions (NFR-22)', async () => {
    const u = await register();
    mailer.sent = [];
    const unknown = await call('POST', '/api/auth/forgot-password', { email: 'nobody@example.com' });
    expect(unknown.status).toBe(200);
    expect(mailer.sent).toHaveLength(0);

    expect((await call('POST', '/api/auth/forgot-password', { email: u.email })).status).toBe(200);
    expect(mailer.sent).toHaveLength(1);
    const token = /code in the app: (\S+)/.exec(mailer.sent[0]!.text)![1]!;
    expect(mailer.sent[0]!.text).toContain('/reset-password?token=');

    expect(
      (await call('POST', '/api/auth/reset-password', { token: 'bogus', password: 'new password 1' })).status,
    ).toBe(400);
    expect((await call('POST', '/api/auth/reset-password', { token, password: 'new password 1' })).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, u.token)).status).toBe(401);
    // Token is single use.
    expect((await call('POST', '/api/auth/reset-password', { token, password: 'new password 2' })).status).toBe(400);
    expect((await call('POST', '/api/auth/login', { email: u.email, password: u.password })).status).toBe(401);
    expect((await call('POST', '/api/auth/login', { email: u.email, password: 'new password 1' })).status).toBe(200);
  });

  it('expires reset tokens', async () => {
    const u = await register();
    mailer.sent = [];
    await call('POST', '/api/auth/forgot-password', { email: u.email });
    const token = /code in the app: (\S+)/.exec(mailer.sent[0]!.text)![1]!;
    clock += config.resetTokenMs + 1;
    expect((await call('POST', '/api/auth/reset-password', { token, password: 'new password 1' })).status).toBe(400);
  });

  it('expires sessions after inactivity', async () => {
    const u = await register();
    clock += config.sessionIdleMs + 1;
    expect((await call('GET', '/api/me', undefined, u.token)).body.error).toBe('session_expired');
  });

  it('supports (mock) platform sign-in and links by email (NFR-20)', async () => {
    const a = await call('POST', '/api/auth/oauth', { provider: 'google', idToken: 'mock:lifter@example.com' });
    expect(a.status).toBe(200);
    const b = await call('POST', '/api/auth/oauth', { provider: 'apple', idToken: 'mock:lifter@example.com' });
    expect(b.body.user.id).toBe(a.body.user.id);
    expect((await call('POST', '/api/auth/oauth', { provider: 'google', idToken: 'forged' })).status).toBe(401);
    expect((await call('POST', '/api/auth/oauth', { provider: 'facebook', idToken: 'mock:a@b.co' })).status).toBe(400);
  });

  it('deletes the account and all data (FR-35)', async () => {
    const u = await register();
    await call('POST', '/api/sync', { since: 0, changes: [rec('workout', 'w1', 1, { name: 'x' })] }, u.token);
    expect((await call('DELETE', '/api/me', undefined, u.token)).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, u.token)).status).toBe(401);
    expect((await call('POST', '/api/auth/login', { email: u.email, password: u.password })).status).toBe(401);
    expect(db.prepare('SELECT COUNT(*) AS c FROM records WHERE user_id = ?').get(u.userId)).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM record_history WHERE user_id = ?').get(u.userId)).toEqual({ c: 0 });
  });
});

function rec(type: string, id: string, updatedAt: number, data: unknown, deleted = false) {
  return { type, id, updatedAt, deleted, data: deleted ? null : data };
}

describe('sync (TR-3, NFR-12, NFR-14, NFR-21, NFR-31)', () => {
  it('requires authentication', async () => {
    expect((await call('POST', '/api/sync', { since: 0, changes: [] })).status).toBe(401);
    expect((await call('POST', '/api/sync', { since: 0, changes: [] }, 'made-up-token')).status).toBe(401);
  });

  it('makes data available on another device', async () => {
    const u = await register();
    const push = await call(
      'POST',
      '/api/sync',
      {
        since: 0,
        changes: [rec('workout', 'w1', 10, { id: 'w1', name: 'Legs' }), rec('settings', 'settings', 5, { unit: 'lb' })],
      },
      u.token,
    );
    expect(push.status).toBe(200);
    expect(push.body.cursor).toBeGreaterThan(0);

    const device2 = (await call('POST', '/api/auth/login', { email: u.email, password: u.password })).body.token;
    const pull = await call('POST', '/api/sync', { since: 0, changes: [] }, device2);
    expect(pull.body.changes.map((c: any) => [c.type, c.id, c.data])).toEqual([
      ['workout', 'w1', { id: 'w1', name: 'Legs' }],
      ['settings', 'settings', { unit: 'lb' }],
    ]);
    const again = await call('POST', '/api/sync', { since: pull.body.cursor, changes: [] }, device2);
    expect(again.body.changes).toEqual([]);
  });

  it('stores record data encrypted at rest (NFR-18)', async () => {
    const u = await register();
    await call(
      'POST',
      '/api/sync',
      { since: 0, changes: [rec('bodyweight', 'b1', 1, { weight: 81.5, date: '2026-01-01' })] },
      u.token,
    );
    const row = db.prepare('SELECT data FROM records WHERE user_id = ?').get(u.userId) as { data: string };
    expect(row.data).toMatch(/^v1\./);
    expect(row.data).not.toContain('81.5');
  });

  it('isolates users from each other (NFR-21)', async () => {
    const a = await register();
    const b = await register();
    await call('POST', '/api/sync', { since: 0, changes: [rec('workout', 'shared-id', 1, { owner: 'a' })] }, a.token);
    await call('POST', '/api/sync', { since: 0, changes: [rec('workout', 'shared-id', 1, { owner: 'b' })] }, b.token);
    const pullA = await call('POST', '/api/sync', { since: 0, changes: [] }, a.token);
    expect(pullA.body.changes.map((c: any) => c.data)).toEqual([{ owner: 'a' }]);
    const exportB = await call('GET', '/api/me/export', undefined, b.token);
    expect(exportB.body.records.map((r: any) => r.data)).toEqual([{ owner: 'b' }]);
  });

  it('resolves conflicts by last modification and archives the losing version', async () => {
    const u = await register();
    await call('POST', '/api/sync', { since: 0, changes: [rec('template', 't1', 100, { name: 'v1' })] }, u.token);
    // Device B edited later.
    await call('POST', '/api/sync', { since: 0, changes: [rec('template', 't1', 300, { name: 'B newer' })] }, u.token);
    // Device A pushes an older edit made offline: rejected, server version returned.
    const a = await call(
      'POST',
      '/api/sync',
      { since: 999999, changes: [rec('template', 't1', 200, { name: 'A older' })] },
      u.token,
    );
    expect(a.body.rejected).toEqual([{ type: 'template', id: 't1' }]);
    expect(a.body.changes.map((c: any) => c.data)).toEqual([{ name: 'B newer' }]);
    const history = db
      .prepare('SELECT reason, data FROM record_history WHERE user_id = ? ORDER BY rowid')
      .all(u.userId) as Array<{ reason: string; data: string }>;
    expect(history.map((h) => h.reason)).toEqual(['replaced', 'rejected_older']);
    expect(decrypt(config.encryptionKey, history[0]!.data)).toContain('v1');
    expect(decrypt(config.encryptionKey, history[1]!.data)).toContain('A older');
  });

  it('propagates deletions as tombstones', async () => {
    const u = await register();
    const first = await call(
      'POST',
      '/api/sync',
      { since: 0, changes: [rec('workout', 'w9', 1, { name: 'x' })] },
      u.token,
    );
    await call(
      'POST',
      '/api/sync',
      { since: first.body.cursor, changes: [rec('workout', 'w9', 2, null, true)] },
      u.token,
    );
    const pull = await call('POST', '/api/sync', { since: first.body.cursor, changes: [] }, u.token);
    expect(pull.body.changes).toEqual([expect.objectContaining({ id: 'w9', deleted: true, data: null })]);
  });

  it('validates input', async () => {
    const u = await register();
    expect(
      (
        await call(
          'POST',
          '/api/sync',
          { since: 0, changes: [{ type: 'evil', id: 'x', updatedAt: 1, data: {} }] },
          u.token,
        )
      ).status,
    ).toBe(400);
    expect((await call('POST', '/api/sync', { since: -1, changes: [] }, u.token)).status).toBe(400);
    expect(
      (
        await call(
          'POST',
          '/api/sync',
          { since: 0, changes: [{ type: 'workout', id: 'x', updatedAt: 'now', data: {} }] },
          u.token,
        )
      ).status,
    ).toBe(400);
  });
});

describe('misc', () => {
  it('reports health and config', async () => {
    expect((await call('GET', '/api/health')).body).toEqual({ ok: true });
    expect((await call('GET', '/api/config')).body.mockOAuth).toBe(true);
    expect((await call('GET', '/api/nope')).status).toBe(404);
  });

  it('refuses insecure production configuration', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/MOCK_OAUTH|DATA_ENCRYPTION_KEY/);
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        MOCK_OAUTH: 'false',
        DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).not.toThrow();
  });
});
