import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase, type DB } from '../src/db.ts';
import { createConsoleMailer, type Mailer } from '../src/mailer.ts';

let server: Server;
let base: string;
let db: DB;
let mailer: Mailer;
let clock: number;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  clock = Date.UTC(2026, 5, 1);
  db = openDatabase(':memory:');
  mailer = createConsoleMailer(false);
  const config = loadConfig({}, { encryptionKey: randomBytes(32), mockPlatformSignIn: true, requireHttps: false });
  const app = createApp({ config, db, mailer, now: () => clock, log: () => {} });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((r) => server.close(r));
  db.close();
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function register(email = 'lifter@example.com', password = 'correct horse') {
  const r = await call('POST', '/auth/register', { email, password });
  expect(r.status).toBe(201);
  return r.body.token as string;
}

const rec = (collection: string, id: string, updatedAt: number, extra: object = {}) => ({
  collection,
  id,
  updatedAt,
  deleted: false,
  data: { id, updatedAt, ...extra },
});

describe('accounts and sessions', () => {
  it('registers, rejects duplicates and weak passwords, and logs in', async () => {
    await register();
    expect((await call('POST', '/auth/register', { email: 'LIFTER@example.com ', password: 'another pass' })).status).toBe(409);
    expect((await call('POST', '/auth/register', { email: 'x@example.com', password: 'short' })).status).toBe(400);
    expect((await call('POST', '/auth/register', { email: 'not-an-email', password: 'long enough' })).status).toBe(400);
    expect((await call('POST', '/auth/login', { email: 'lifter@example.com', password: 'wrong pass' })).status).toBe(401);
    const ok = await call('POST', '/auth/login', { email: 'Lifter@Example.com', password: 'correct horse' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('lifter@example.com');
  });

  it('never stores the password in plain text', async () => {
    await register();
    const row = db.prepare('SELECT password_hash FROM users').get() as { password_hash: string };
    expect(row.password_hash).toMatch(/^scrypt\$/);
    expect(row.password_hash).not.toContain('correct horse');
  });

  it('requires authorisation and logs out', async () => {
    expect((await call('GET', '/auth/me')).status).toBe(401);
    expect((await call('GET', '/auth/me', undefined, 'garbage')).status).toBe(401);
    const token = await register();
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(200);
    expect((await call('POST', '/auth/logout', {}, token)).status).toBe(200);
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(401);
  });

  it('expires sessions after inactivity', async () => {
    const token = await register();
    clock += 29 * DAY;
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(200);
    clock += 29 * DAY;
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(200);
    clock += 31 * DAY;
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(401);
  });

  it('resets a forgotten password via emailed token and revokes old sessions', async () => {
    const oldToken = await register();
    expect((await call('POST', '/auth/forgot-password', { email: 'nobody@example.com' })).body).toEqual({ ok: true });
    expect(mailer.outbox).toHaveLength(0);
    await call('POST', '/auth/forgot-password', { email: 'lifter@example.com' });
    expect(mailer.outbox).toHaveLength(1);
    const resetToken = /token=([\w-]+)/.exec(mailer.outbox![0].text)![1];
    expect((await call('POST', '/auth/reset-password', { token: 'bad', password: 'new password 1' })).status).toBe(400);
    const r = await call('POST', '/auth/reset-password', { token: resetToken, password: 'new password 1' });
    expect(r.status).toBe(200);
    expect((await call('GET', '/auth/me', undefined, oldToken)).status).toBe(401);
    expect((await call('POST', '/auth/reset-password', { token: resetToken, password: 'again again' })).status).toBe(400);
    expect((await call('POST', '/auth/login', { email: 'lifter@example.com', password: 'new password 1' })).status).toBe(200);
  });

  it('expires reset tokens after 30 minutes', async () => {
    await register();
    await call('POST', '/auth/forgot-password', { email: 'lifter@example.com' });
    const resetToken = /token=([\w-]+)/.exec(mailer.outbox![0].text)![1];
    clock += 31 * 60 * 1000;
    expect((await call('POST', '/auth/reset-password', { token: resetToken, password: 'new password 1' })).status).toBe(400);
  });

  it('changing the password revokes other sessions', async () => {
    const a = await register();
    const b = (await call('POST', '/auth/login', { email: 'lifter@example.com', password: 'correct horse' })).body.token;
    expect((await call('POST', '/auth/change-password', { currentPassword: 'nope', newPassword: 'whatever123' }, a)).status).toBe(401);
    expect((await call('POST', '/auth/change-password', { currentPassword: 'correct horse', newPassword: 'whatever123' }, a)).status).toBe(200);
    expect((await call('GET', '/auth/me', undefined, a)).status).toBe(200);
    expect((await call('GET', '/auth/me', undefined, b)).status).toBe(401);
  });

  it('supports the mock platform sign-in stand-in without taking over other accounts', async () => {
    const r = await call('POST', '/auth/platform', { provider: 'google', email: 'g@example.com' });
    expect(r.status).toBe(200);
    expect(r.body.user.provider).toBe('google');
    expect((await call('POST', '/auth/platform', { provider: 'google', email: 'g@example.com' })).body.user.id).toBe(r.body.user.id);
    expect((await call('POST', '/auth/platform', { provider: 'myspace', email: 'g@example.com' })).status).toBe(400);
    await register('pw@example.com');
    expect((await call('POST', '/auth/platform', { provider: 'apple', email: 'pw@example.com' })).status).toBe(409);
  });

  it('returns 409 for simultaneous registrations of one email', async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() => call('POST', '/auth/register', { email: 'race@example.com', password: 'long enough' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });
});

describe('sync', () => {
  it('pushes and pulls records between devices and propagates deletions', async () => {
    const token = await register();
    const pushed = await call('POST', '/sync', { cursor: 0, changes: [rec('templates', 't1', 100, { name: 'Push' })] }, token);
    expect(pushed.status).toBe(200);
    expect(pushed.body.changes).toEqual([]); // own writes are not echoed back
    const deviceB = await call('POST', '/sync', { cursor: 0, changes: [] }, token);
    expect(deviceB.body.changes).toEqual([rec('templates', 't1', 100, { name: 'Push' })]);

    const del = { ...rec('templates', 't1', 200, { name: 'Push', deleted: true }), deleted: true };
    await call('POST', '/sync', { cursor: deviceB.body.cursor, changes: [del] }, token);
    const again = await call('POST', '/sync', { cursor: pushed.body.cursor, changes: [] }, token);
    expect(again.body.changes).toHaveLength(1);
    expect(again.body.changes[0].deleted).toBe(true);
  });

  it('resolves concurrent edits by newest edit and archives the losing version', async () => {
    const token = await register();
    const first = await call('POST', '/sync', { cursor: 0, changes: [rec('sessions', 's1', 100, { note: 'base' })] }, token);
    const cursor = first.body.cursor;
    // Device A edits at t=300 and syncs first.
    await call('POST', '/sync', { cursor, changes: [rec('sessions', 's1', 300, { note: 'from A' })] }, token);
    // Device B edited at t=200 (older) without having seen A's change.
    const b = await call('POST', '/sync', { cursor, changes: [rec('sessions', 's1', 200, { note: 'from B' })] }, token);
    expect(b.body.conflicts).toBe(1);
    expect(b.body.changes.find((c: any) => c.id === 's1').data.note).toBe('from A');
    const exp = await call('GET', '/account/export', undefined, token);
    expect(exp.body.records.sessions[0].note).toBe('from A');
    expect(exp.body.conflicts).toHaveLength(1);
    expect(exp.body.conflicts[0].data.note).toBe('from B');
  });

  it('does not count identical re-pushes or sequential edits as conflicts', async () => {
    const token = await register();
    const r1 = await call('POST', '/sync', { cursor: 0, changes: [rec('bodyweight', 'b1', 100, { weightKg: 80 })] }, token);
    const r2 = await call('POST', '/sync', { cursor: r1.body.cursor, changes: [rec('bodyweight', 'b1', 100, { weightKg: 80 })] }, token);
    expect(r2.body.conflicts).toBe(0);
    const r3 = await call('POST', '/sync', { cursor: r2.body.cursor, changes: [rec('bodyweight', 'b1', 150, { weightKg: 81 })] }, token);
    expect(r3.body.conflicts).toBe(0);
  });

  it('pages large pulls and advances the cursor without losing records', async () => {
    const token = await register();
    const changes = Array.from({ length: 2500 }, (_, i) => rec('bodyweight', `b${i}`, 100 + i, { weightKg: 80 }));
    await call('POST', '/sync', { cursor: 0, changes }, token);
    const seen = new Set<string>();
    let cursor = 0;
    let pages = 0;
    for (;;) {
      const r = await call('POST', '/sync', { cursor, changes: [] }, token);
      r.body.changes.forEach((c: any) => seen.add(c.id));
      cursor = r.body.cursor;
      pages++;
      if (!r.body.more) break;
    }
    expect(seen.size).toBe(2500);
    expect(pages).toBe(3);
    expect((await call('POST', '/sync', { cursor, changes: [] }, token)).body.changes).toEqual([]);
  });

  it('validates change records', async () => {
    const token = await register();
    expect((await call('POST', '/sync', { cursor: 0, changes: [rec('passwords', 'x', 1)] }, token)).status).toBe(400);
    const mismatched = { ...rec('templates', 'a', 1), data: { id: 'b', updatedAt: 1 } };
    expect((await call('POST', '/sync', { cursor: 0, changes: [mismatched] }, token)).status).toBe(400);
    expect((await call('POST', '/sync', { cursor: 0, changes: [] })).status).toBe(401);
  });

  it('isolates users from each other', async () => {
    const alice = await register('alice@example.com');
    const bob = await register('bob@example.com');
    await call('POST', '/sync', { cursor: 0, changes: [rec('templates', 'shared-id', 100, { name: 'Alice only' })] }, alice);
    const bobView = await call('POST', '/sync', { cursor: 0, changes: [] }, bob);
    expect(bobView.body.changes).toEqual([]);
    await call('POST', '/sync', { cursor: 0, changes: [rec('templates', 'shared-id', 50, { name: 'Bob' })] }, bob);
    const aliceView = await call('POST', '/sync', { cursor: 0, changes: [] }, alice);
    expect(aliceView.body.changes[0].data.name).toBe('Alice only');
  });

  it('encrypts record data at rest', async () => {
    const token = await register();
    await call('POST', '/sync', { cursor: 0, changes: [rec('bodyweight', 'b1', 100, { weightKg: 81.234 })] }, token);
    const row = db.prepare('SELECT data FROM records').get() as { data: Uint8Array };
    expect(Buffer.from(row.data).toString('latin1')).not.toContain('81.234');
  });
});

describe('account data rights', () => {
  it('deletes the account and all data after password confirmation', async () => {
    const token = await register();
    await call('POST', '/sync', { cursor: 0, changes: [rec('sessions', 's1', 1)] }, token);
    expect((await call('DELETE', '/account', { confirm: true, password: 'bad password' }, token)).status).toBe(401);
    expect((await call('DELETE', '/account', { password: 'correct horse' }, token)).status).toBe(400);
    expect((await call('DELETE', '/account', { confirm: true, password: 'correct horse' }, token)).status).toBe(200);
    expect((await call('GET', '/auth/me', undefined, token)).status).toBe(401);
    for (const t of ['users', 'sessions', 'records', 'conflicts', 'password_resets']) {
      expect((db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n, t).toBe(0);
    }
    expect((await call('POST', '/auth/login', { email: 'lifter@example.com', password: 'correct horse' })).status).toBe(401);
  });
});
