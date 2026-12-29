import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { openDatabase } from '../src/db.ts';
import type { Mailer } from '../src/email.ts';

const sent: { to: string; body: string }[] = [];
const mailer: Mailer = {
  async send(to, _subject, body) {
    sent.push({ to, body });
  },
};

const config: Config = {
  port: 0,
  databasePath: ':memory:',
  encryptionKey: crypto.randomBytes(32),
  sessionIdleDays: 30,
  sessionMaxDays: 180,
  corsOrigins: ['http://localhost:8081'],
  production: false,
  emailMode: 'console',
};

const db = openDatabase(':memory:');
let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

before(async () => {
  server = createApp(db, config, mailer).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const rec = (collection: string, id: string, updatedAt: number, extra: Record<string, unknown> = {}) => ({
  collection,
  id,
  updatedAt,
  deletedAt: null,
  data: { id, updatedAt, name: `n-${id}`, ...extra },
});

describe('auth', () => {
  it('registers, rejects duplicates and weak passwords', async () => {
    const r = await call('POST', '/api/auth/register', { email: 'A@Example.com', password: 'longenough' });
    assert.equal(r.status, 201);
    assert.equal(r.body.user.email, 'a@example.com');
    assert.ok(r.body.token);
    assert.equal((await call('POST', '/api/auth/register', { email: 'a@example.com', password: 'longenough' })).status, 409);
    assert.equal((await call('POST', '/api/auth/register', { email: 'b@example.com', password: 'short' })).status, 400);
    assert.equal((await call('POST', '/api/auth/register', { email: 'not-an-email', password: 'longenough' })).status, 400);
  });

  it('never stores plain-text passwords', () => {
    const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('a@example.com') as { password_hash: string };
    assert.ok(row.password_hash.startsWith('scrypt$'));
    assert.ok(!row.password_hash.includes('longenough'));
  });

  it('logs in and out; a revoked token stops working', async () => {
    assert.equal((await call('POST', '/api/auth/login', { email: 'a@example.com', password: 'wrongpass' })).status, 401);
    const { body } = await call('POST', '/api/auth/login', { email: 'a@example.com', password: 'longenough' });
    assert.equal((await call('GET', '/api/me', undefined, body.token)).status, 200);
    await call('POST', '/api/auth/logout', {}, body.token);
    assert.equal((await call('GET', '/api/me', undefined, body.token)).status, 401);
  });

  it('expires idle sessions', async () => {
    const { body } = await call('POST', '/api/auth/login', { email: 'a@example.com', password: 'longenough' });
    db.prepare('UPDATE sessions SET last_used_at = ?').run(Date.now() - 31 * 86400000);
    assert.equal((await call('GET', '/api/me', undefined, body.token)).status, 401);
  });

  it('rejects requests without a valid token', async () => {
    assert.equal((await call('POST', '/api/sync', { cursor: 0, changes: [] })).status, 401);
    assert.equal((await call('POST', '/api/sync', { cursor: 0, changes: [] }, 'garbage')).status, 401);
  });

  it('resets a forgotten password with the emailed code and revokes old sessions', async () => {
    const old = (await call('POST', '/api/auth/login', { email: 'a@example.com', password: 'longenough' })).body.token;
    assert.equal((await call('POST', '/api/auth/forgot', { email: 'nobody@example.com' })).status, 200);
    assert.equal(sent.length, 0, 'no email for unknown accounts');
    await call('POST', '/api/auth/forgot', { email: 'a@example.com' });
    const code = /code is: (\S+)/.exec(sent[0].body)![1];
    assert.equal(
      (await call('POST', '/api/auth/reset', { email: 'a@example.com', code: 'AAAA-AAAA', password: 'newpassword' })).status,
      400,
    );
    const r = await call('POST', '/api/auth/reset', { email: 'a@example.com', code, password: 'newpassword' });
    assert.equal(r.status, 200);
    assert.equal((await call('GET', '/api/me', undefined, old)).status, 401, 'old session revoked');
    assert.equal((await call('POST', '/api/auth/reset', { email: 'a@example.com', code, password: 'another1' })).status, 400, 'code single-use');
    assert.equal((await call('POST', '/api/auth/login', { email: 'a@example.com', password: 'newpassword' })).status, 200);
  });
});

describe('sync', () => {
  let alice = '';
  let bob = '';
  before(async () => {
    alice = (await call('POST', '/api/auth/register', { email: 'alice@example.com', password: 'alicepass1' })).body.token;
    bob = (await call('POST', '/api/auth/register', { email: 'bob@example.com', password: 'bobpass12' })).body.token;
  });

  it('stores pushed records and returns them to another device', async () => {
    const r = await call('POST', '/api/sync', { cursor: 0, changes: [rec('workouts', 'w1', 100), rec('bodyweights', 'b1', 100)] }, alice);
    assert.equal(r.status, 200);
    assert.equal(r.body.accepted.length, 2);
    assert.equal(r.body.changes.length, 0, 'own pushes are not echoed back');
    const other = await call('POST', '/api/sync', { cursor: 0, changes: [] }, alice);
    assert.deepEqual(other.body.changes.map((c: any) => c.id).sort(), ['b1', 'w1']);
    assert.equal(other.body.cursor, r.body.cursor);
    const again = await call('POST', '/api/sync', { cursor: other.body.cursor, changes: [] }, alice);
    assert.equal(again.body.changes.length, 0);
  });

  it('encrypts record data at rest', () => {
    const row = db.prepare("SELECT data FROM records WHERE id = 'w1'").get() as { data: string };
    assert.ok(row.data.startsWith('v1.'));
    assert.ok(!row.data.includes('n-w1'));
  });

  it('isolates users from each other', async () => {
    const r = await call('POST', '/api/sync', { cursor: 0, changes: [] }, bob);
    assert.equal(r.body.changes.length, 0);
    // Bob writing the same id creates his own record and does not touch Alice's.
    await call('POST', '/api/sync', { cursor: 0, changes: [rec('workouts', 'w1', 999, { name: 'bob' })] }, bob);
    const a = await call('POST', '/api/sync', { cursor: 0, changes: [] }, alice);
    assert.equal(a.body.changes.find((c: any) => c.id === 'w1').data.name, 'n-w1');
  });

  it('rejects an older version and returns the newer one as a conflict', async () => {
    await call('POST', '/api/sync', { cursor: 0, changes: [rec('workouts', 'w2', 200, { name: 'phone' })] }, alice);
    const r = await call('POST', '/api/sync', { cursor: 0, changes: [rec('workouts', 'w2', 150, { name: 'laptop' })] }, alice);
    assert.equal(r.body.accepted.length, 0);
    assert.equal(r.body.conflicts[0].data.name, 'phone');
  });

  it('syncs deletions as tombstones', async () => {
    const del = { ...rec('workouts', 'w1', 300), deletedAt: 300 };
    await call('POST', '/api/sync', { cursor: 0, changes: [del] }, alice);
    const r = await call('POST', '/api/sync', { cursor: 0, changes: [] }, alice);
    assert.equal(r.body.changes.find((c: any) => c.id === 'w1').deletedAt, 300);
  });

  it('validates records', async () => {
    assert.equal((await call('POST', '/api/sync', { cursor: 0, changes: [{ collection: 'users', id: 'x', updatedAt: 1, data: { id: 'x' } }] }, alice)).status, 400);
    assert.equal((await call('POST', '/api/sync', { cursor: 0, changes: [{ collection: 'workouts', id: 'x', updatedAt: 1, data: { id: 'y' } }] }, alice)).status, 400);
  });

  it('exports all of the user’s data', async () => {
    const r = await call('GET', '/api/account/export', undefined, alice);
    assert.equal(r.status, 200);
    assert.equal(r.body.account.email, 'alice@example.com');
    assert.deepEqual(r.body.data.bodyweights.map((b: any) => b.id), ['b1']);
    assert.ok(!r.body.data.workouts.some((w: any) => w.id === 'w1'), 'deleted records not exported');
  });

  it('deletes the account and all its data', async () => {
    assert.equal((await call('DELETE', '/api/account', { password: 'wrong' }, alice)).status, 401);
    const r = await call('DELETE', '/api/account', { password: 'alicepass1' }, alice);
    assert.equal(r.status, 200);
    assert.equal((await call('GET', '/api/me', undefined, alice)).status, 401);
    const left = db
      .prepare("SELECT COUNT(*) n FROM records r JOIN users u ON u.id = r.user_id WHERE u.email = 'alice@example.com'")
      .get() as { n: number };
    assert.equal(left.n, 0);
    const orphans = db.prepare('SELECT COUNT(*) n FROM records WHERE user_id NOT IN (SELECT id FROM users)').get() as { n: number };
    assert.equal(orphans.n, 0);
    assert.equal((await call('POST', '/api/auth/login', { email: 'alice@example.com', password: 'alicepass1' })).status, 401);
  });
});
