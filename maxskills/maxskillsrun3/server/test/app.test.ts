import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../src/app.ts';

const logs: string[] = [];
const { server, db } = createApp({ dbPath: ':memory:', dataKey: randomBytes(32), sessionIdleDays: 30, mockOAuth: true, corsOrigin: '*', log: (m) => logs.push(m) });
let base = '';

before(async () => {
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${(server.address() as any).port}`;
});
after(() => server.close());

async function call(path: string, method = 'GET', body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}

describe('auth', () => {
  it('registers, rejects duplicates and bad input, and logs in', async () => {
    assert.equal((await call('/auth/register', 'POST', { email: 'a@x.io', password: 'short' })).status, 400);
    assert.equal((await call('/auth/register', 'POST', { email: 'nope', password: 'longenough' })).status, 400);
    const r = await call('/auth/register', 'POST', { email: 'A@x.io', password: 'longenough' });
    assert.equal(r.status, 200);
    assert.equal(r.body.email, 'a@x.io');
    assert.equal((await call('/auth/register', 'POST', { email: 'a@x.io', password: 'longenough' })).status, 409);
    assert.equal((await call('/auth/login', 'POST', { email: 'a@x.io', password: 'wrongpass' })).status, 401);
    assert.equal((await call('/auth/login', 'POST', { email: 'a@x.io', password: 'longenough' })).status, 200);
  });

  it('never stores the password in plain text', () => {
    const row = db.prepare('SELECT pw_hash FROM users WHERE email = ?').get('a@x.io') as any;
    assert.match(row.pw_hash, /^scrypt\$/);
    assert.ok(!row.pw_hash.includes('longenough'));
  });

  it('requires a valid token and supports logout', async () => {
    assert.equal((await call('/sync', 'POST', {})).status, 401);
    assert.equal((await call('/sync', 'POST', {}, 'garbage')).status, 401);
    const { body } = await call('/auth/login', 'POST', { email: 'a@x.io', password: 'longenough' });
    assert.equal((await call('/auth/logout', 'POST', undefined, body.token)).status, 200);
    assert.equal((await call('/sync', 'POST', {}, body.token)).status, 401);
  });

  it('expires idle sessions', async () => {
    const { body } = await call('/auth/login', 'POST', { email: 'a@x.io', password: 'longenough' });
    db.prepare('UPDATE tokens SET last_used = ?').run(Date.now() - 31 * 86_400_000);
    assert.equal((await call('/sync', 'POST', {}, body.token)).status, 401);
  });

  it('resets a forgotten password via an emailed code and revokes old sessions', async () => {
    const old = (await call('/auth/login', 'POST', { email: 'a@x.io', password: 'longenough' })).body.token;
    assert.equal((await call('/auth/forgot', 'POST', { email: 'unknown@x.io' })).status, 200);
    await call('/auth/forgot', 'POST', { email: 'a@x.io' });
    const code = /reset code is (\d{6})/.exec(logs.join('\n'))![1];
    assert.equal((await call('/auth/reset', 'POST', { email: 'a@x.io', code: '000000' === code ? '111111' : '000000', password: 'newpassword' })).status, 400);
    const r = await call('/auth/reset', 'POST', { email: 'a@x.io', code, password: 'newpassword' });
    assert.equal(r.status, 200);
    assert.equal((await call('/sync', 'POST', {}, old)).status, 401);
    assert.equal((await call('/auth/login', 'POST', { email: 'a@x.io', password: 'newpassword' })).status, 200);
    assert.equal((await call('/auth/reset', 'POST', { email: 'a@x.io', code, password: 'another1' })).status, 400); // single use
  });

  it('throttles repeated failed sign-ins', async () => {
    await call('/auth/register', 'POST', { email: 'brute@x.io', password: 'longenough' });
    for (let i = 0; i < 10; i++) await call('/auth/login', 'POST', { email: 'brute@x.io', password: 'wrong' + i });
    assert.equal((await call('/auth/login', 'POST', { email: 'brute@x.io', password: 'longenough' })).status, 429);
  });
});

describe('sync', () => {
  let a = '';
  let b = '';
  before(async () => {
    a = (await call('/auth/register', 'POST', { email: 'sync@x.io', password: 'longenough' })).body.token;
    b = (await call('/auth/oauth', 'POST', { provider: 'google', email: 'other@x.io' })).body.token;
  });

  it('round-trips records between two devices of one user', async () => {
    const session = { id: 's1', updatedAt: 100, name: 'Legs', startedAt: 1, endedAt: 2, exercises: [] };
    const push = await call('/sync', 'POST', { cursor: 0, changes: { sessions: [session], settings: { unit: 'lb', updatedAt: 5 } } }, a);
    assert.equal(push.status, 200);
    const device2 = (await call('/auth/login', 'POST', { email: 'sync@x.io', password: 'longenough' })).body.token;
    const pull = await call('/sync', 'POST', { cursor: 0, changes: {} }, device2);
    assert.deepEqual(pull.body.changes.sessions, [session]);
    assert.equal(pull.body.changes.settings.unit, 'lb');
    const again = await call('/sync', 'POST', { cursor: pull.body.cursor, changes: {} }, device2);
    assert.deepEqual(again.body.changes, {});
  });

  it('keeps the newest version (last write wins) including deletions', async () => {
    await call('/sync', 'POST', { changes: { sessions: [{ id: 's1', updatedAt: 50, name: 'Older' }] } }, a);
    let pull = await call('/sync', 'POST', { cursor: 0 }, a);
    assert.equal(pull.body.changes.sessions[0].name, 'Legs');
    await call('/sync', 'POST', { changes: { sessions: [{ id: 's1', updatedAt: 200, deleted: true }] } }, a);
    pull = await call('/sync', 'POST', { cursor: 0 }, a);
    assert.equal(pull.body.changes.sessions[0].deleted, true);
  });

  it('isolates users from each other', async () => {
    const pull = await call('/sync', 'POST', { cursor: 0 }, b);
    assert.deepEqual(pull.body.changes, {});
  });

  it('encrypts training data at rest', () => {
    const rows = db.prepare('SELECT data FROM records').all() as any[];
    assert.ok(rows.length > 0);
    for (const r of rows) assert.ok(!Buffer.from(r.data).toString('utf8').includes('Legs'));
  });

  it('validates input', async () => {
    assert.equal((await call('/sync', 'POST', { changes: { users: [] } }, a)).status, 400);
    assert.equal((await call('/sync', 'POST', { changes: { sessions: [{ id: 5 }] } }, a)).status, 400);
    const res = await fetch(base + '/sync', { method: 'POST', headers: { Authorization: `Bearer ${a}` }, body: '{bad' });
    assert.equal(res.status, 400);
  });

  it('exports and deletes the account with all data', async () => {
    const exp = await call('/account/export', 'GET', undefined, a);
    assert.equal(exp.body.user.email, 'sync@x.io');
    assert.equal(exp.body.data.sessions.length, 1);
    assert.equal((await call('/account', 'DELETE', undefined, a)).status, 200);
    assert.equal((await call('/sync', 'POST', {}, a)).status, 401);
    const left = db.prepare("SELECT COUNT(*) AS n FROM records r JOIN users u ON u.id = r.user_id WHERE u.email = 'sync@x.io'").get() as any;
    assert.equal(left.n, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM records').get() as any).n, 0);
  });
});
