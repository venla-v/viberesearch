import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import type { Email } from '../src/mailer.ts';
import { createCipher } from '../src/security.ts';

const outbox: Email[] = [];
let clock = Date.now();
const db = openDb(':memory:');
const config = { ...loadConfig({}), logRequests: false, authRateLimit: 1000 };
const app = createApp({
  db,
  config,
  cipher: createCipher(crypto.randomBytes(32).toString('base64')),
  mailer: { send: async (e) => void outbox.push(e) },
  now: () => clock,
});
let base = '';
let server: ReturnType<typeof app.listen>;

before(async () => {
  await new Promise<void>((r) => {
    server = app.listen(0, () => r());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const workoutRec = (id: string, updatedAt: number, name: string, baseUpdatedAt: number | null = null) => ({
  kind: 'workout',
  id,
  updatedAt,
  deletedAt: null,
  baseUpdatedAt,
  data: { id, name, startedAt: 1, endedAt: 2, exercises: [{ key: 'k', exerciseId: 'bi-squat', sets: [{ id: 's', reps: 5, weight: 100, completed: true }] }] },
});

describe('accounts (FR-31, FR-32, NFR-19, NFR-22)', () => {
  let token = '';

  it('registers, rejects duplicates and weak passwords', async () => {
    const r = await call('POST', '/auth/register', { email: 'Ann@Example.com', password: 'longpassword' });
    assert.equal(r.status, 201);
    assert.equal(r.body.user.email, 'ann@example.com');
    token = r.body.token;
    assert.equal((await call('POST', '/auth/register', { email: 'ann@example.com', password: 'longpassword' })).status, 409);
    assert.equal((await call('POST', '/auth/register', { email: 'b@example.com', password: 'short' })).status, 400);
    assert.equal((await call('POST', '/auth/register', { email: 'not-an-email', password: 'longpassword' })).status, 400);
  });

  it('never stores plain-text passwords', () => {
    const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('ann@example.com') as { password_hash: string };
    assert.match(row.password_hash, /^scrypt\$/);
    assert.ok(!row.password_hash.includes('longpassword'));
  });

  it('logs in and out', async () => {
    assert.equal((await call('POST', '/auth/login', { email: 'ann@example.com', password: 'wrong-password' })).status, 401);
    assert.equal((await call('POST', '/auth/login', { email: 'nobody@example.com', password: 'whatever1' })).status, 401);
    const r = await call('POST', '/auth/login', { email: 'ann@example.com', password: 'longpassword' });
    assert.equal(r.status, 200);
    assert.equal((await call('GET', '/me', undefined, r.body.token)).status, 200);
    assert.equal((await call('POST', '/auth/logout', undefined, r.body.token)).status, 200);
    assert.equal((await call('GET', '/me', undefined, r.body.token)).status, 401);
    assert.equal((await call('GET', '/me')).status, 401);
  });

  it('expires sessions after inactivity', async () => {
    const r = await call('POST', '/auth/login', { email: 'ann@example.com', password: 'longpassword' });
    clock += (config.sessionIdleDays + 1) * 86_400_000;
    assert.equal((await call('GET', '/me', undefined, r.body.token)).status, 401);
    // the earlier session also expired
    assert.equal((await call('GET', '/me', undefined, token)).status, 401);
  });

  it('resets a forgotten password and revokes sessions', async () => {
    const s = await call('POST', '/auth/login', { email: 'ann@example.com', password: 'longpassword' });
    outbox.length = 0;
    assert.equal((await call('POST', '/auth/forgot-password', { email: 'nobody@example.com' })).status, 200);
    assert.equal(outbox.length, 0);
    assert.equal((await call('POST', '/auth/forgot-password', { email: 'ann@example.com' })).status, 200);
    assert.equal(outbox.length, 1);
    const resetToken = /token=([^\s]+)/.exec(outbox[0].text)![1];
    assert.equal((await call('POST', '/auth/reset-password', { token: 'bogus', password: 'newpassword1' })).status, 400);
    assert.equal((await call('POST', '/auth/reset-password', { token: decodeURIComponent(resetToken), password: 'newpassword1' })).status, 200);
    // token is single use
    assert.equal((await call('POST', '/auth/reset-password', { token: decodeURIComponent(resetToken), password: 'newpassword2' })).status, 400);
    assert.equal((await call('GET', '/me', undefined, s.body.token)).status, 401);
    assert.equal((await call('POST', '/auth/login', { email: 'ann@example.com', password: 'newpassword1' })).status, 200);
  });

  it('expires reset tokens', async () => {
    outbox.length = 0;
    await call('POST', '/auth/forgot-password', { email: 'ann@example.com' });
    const t = decodeURIComponent(/token=([^\s]+)/.exec(outbox[0].text)![1]);
    clock += 2 * 3600_000;
    assert.equal((await call('POST', '/auth/reset-password', { token: t, password: 'newpassword3' })).status, 400);
  });

  it('supports mock Apple/Google sign-in in development (NFR-20)', async () => {
    const g = await call('POST', '/auth/oauth/google', { email: 'gina@example.com' });
    assert.equal(g.status, 200);
    assert.deepEqual(g.body.user.providers, ['google']);
    const again = await call('POST', '/auth/oauth/google', { email: 'gina@example.com' });
    assert.equal(again.body.user.id, g.body.user.id);
    assert.equal((await call('POST', '/auth/oauth/facebook', { email: 'x@example.com' })).status, 404);
  });
});

describe('sync, export and deletion (NFR-12, NFR-14, NFR-18, NFR-21, FR-35)', () => {
  let a = '';
  let b = '';

  before(async () => {
    a = (await call('POST', '/auth/register', { email: 'sync-a@example.com', password: 'password-a' })).body.token;
    b = (await call('POST', '/auth/register', { email: 'sync-b@example.com', password: 'password-b' })).body.token;
  });

  it('requires authentication', async () => {
    assert.equal((await call('POST', '/sync', { since: 0, changes: [] })).status, 401);
    assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, 'garbage')).status, 401);
  });

  it('pushes and pulls records between devices', async () => {
    const push = await call('POST', '/sync', { since: 0, changes: [workoutRec('w1', 1000, 'Legs')] }, a);
    assert.equal(push.status, 200);
    assert.equal(push.body.records.length, 1);
    assert.ok(push.body.cursor > 0);
    // second device of the same user pulls everything
    const pull = await call('POST', '/sync', { since: 0, changes: [] }, a);
    assert.equal(pull.body.records[0].data.name, 'Legs');
    // incremental pull returns nothing new
    const inc = await call('POST', '/sync', { since: pull.body.cursor, changes: [] }, a);
    assert.equal(inc.body.records.length, 0);
  });

  it('isolates users from each other', async () => {
    const r = await call('POST', '/sync', { since: 0, changes: [] }, b);
    assert.equal(r.body.records.length, 0);
    // user B writing the same id does not touch A's record
    await call('POST', '/sync', { since: 0, changes: [workoutRec('w1', 5000, 'B data')] }, b);
    const ra = await call('POST', '/sync', { since: 0, changes: [] }, a);
    assert.equal(ra.body.records[0].data.name, 'Legs');
  });

  it('encrypts data at rest', () => {
    const rows = db.prepare('SELECT payload FROM records').all() as Array<{ payload: string }>;
    assert.ok(rows.length > 0);
    for (const r of rows) assert.ok(!r.payload.includes('Legs') && !r.payload.includes('bi-squat'));
  });

  it('keeps both versions when a workout is edited on two devices', async () => {
    // device 1 edits based on version 1000
    await call('POST', '/sync', { since: 0, changes: [workoutRec('w1', 2000, 'Legs (phone)', 1000)] }, a);
    // device 2 also edits based on 1000 but syncs later
    const r = await call('POST', '/sync', { since: 0, changes: [workoutRec('w1', 1500, 'Legs (tablet)', 1000)] }, a);
    assert.equal(r.body.conflicts, 1);
    const names = r.body.records.map((x: any) => x.data.name).sort();
    assert.deepEqual(names, ['Legs (phone)', 'Legs (tablet) (conflict copy)']);
  });

  it('syncs deletions as tombstones', async () => {
    const del = { ...workoutRec('w1', 3000, 'Legs (phone)', 2000), deletedAt: 3000 };
    const r = await call('POST', '/sync', { since: 0, changes: [del] }, a);
    assert.equal(r.body.records.find((x: any) => x.id === 'w1').deletedAt, 3000);
  });

  it('rejects invalid changes', async () => {
    assert.equal((await call('POST', '/sync', { since: 0, changes: [{ kind: 'nope' }] }, a)).status, 400);
    assert.equal((await call('POST', '/sync', { since: -1, changes: [] }, a)).status, 400);
  });

  it('exports all data and deletes the account', async () => {
    const ex = await call('GET', '/account/export', undefined, a);
    assert.equal(ex.status, 200);
    assert.equal(ex.body.user.email, 'sync-a@example.com');
    assert.ok(ex.body.records.length >= 2);
    assert.equal((await call('DELETE', '/account', {}, a)).status, 400);
    assert.equal((await call('DELETE', '/account', { confirm: 'DELETE' }, a)).status, 200);
    assert.equal((await call('GET', '/me', undefined, a)).status, 401);
    assert.equal((await call('POST', '/auth/login', { email: 'sync-a@example.com', password: 'password-a' })).status, 401);
    const left = db.prepare("SELECT COUNT(*) n FROM records r JOIN users u ON u.id = r.user_id WHERE u.email = 'sync-a@example.com'").get() as { n: number };
    assert.equal(left.n, 0);
    const orphan = db.prepare('SELECT COUNT(*) n FROM records WHERE user_id NOT IN (SELECT id FROM users)').get() as { n: number };
    assert.equal(orphan.n, 0);
  });
});
