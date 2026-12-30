import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const emails = [];
let server, base, db;

before(async () => {
  const created = createApp({ dataKey: 'ab'.repeat(32), sendEmail: m => emails.push(m) });
  db = created.db;
  server = created.app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

async function call(path, { method = 'POST', body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('register validates input and rejects duplicates', async () => {
  assert.equal((await call('/auth/register', { body: { email: 'bad', password: 'longenough' } })).status, 400);
  assert.equal((await call('/auth/register', { body: { email: 'a@x.io', password: 'short' } })).status, 400);
  const ok = await call('/auth/register', { body: { email: 'A@x.io', password: 'password1' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.email, 'a@x.io');
  assert.equal((await call('/auth/register', { body: { email: 'a@x.io', password: 'password1' } })).status, 409);
});

test('passwords are hashed and record data is encrypted at rest', async () => {
  const { body } = await call('/auth/register', { body: { email: 'enc@x.io', password: 'password1' } });
  await call('/sync', { token: body.token, body: { cursor: 0, changes: { bodyweights: [{ id: 'b', updatedAt: 1, weightKg: 81.5, date: '2026-01-01' }] } } });
  const user = db.prepare('SELECT password FROM users WHERE email = ?').get('enc@x.io');
  assert.ok(!user.password.includes('password1'));
  const rec = db.prepare("SELECT data FROM records WHERE id = 'b'").get();
  assert.ok(!rec.data.includes('81.5'));
});

test('sync requires auth and isolates users', async () => {
  assert.equal((await call('/sync', { body: {} })).status, 401);
  const a = (await call('/auth/register', { body: { email: 'u1@x.io', password: 'password1' } })).body.token;
  const b = (await call('/auth/register', { body: { email: 'u2@x.io', password: 'password1' } })).body.token;
  await call('/sync', { token: a, body: { cursor: 0, changes: { sessions: [{ id: 's1', updatedAt: 1, exercises: [] }] } } });
  const other = await call('/sync', { token: b, body: { cursor: 0, changes: {} } });
  assert.deepEqual(other.body.changes, {});
});

test('sync: push, pull by cursor, last write wins, losers kept, bad input rejected', async () => {
  const t = (await call('/auth/register', { body: { email: 'sync@x.io', password: 'password1' } })).body.token;
  const first = await call('/sync', { token: t, body: { cursor: 0, changes: { templates: [{ id: 't1', updatedAt: 10, name: 'A' }] } } });
  assert.equal(first.body.changes.templates[0].name, 'A');
  const c1 = first.body.cursor;

  // A second device sends an older edit: rejected, but kept in conflicts.
  const stale = await call('/sync', { token: t, body: { cursor: c1, changes: { templates: [{ id: 't1', updatedAt: 5, name: 'old' }] } } });
  assert.deepEqual(stale.body.changes, {});
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM conflicts WHERE id = 't1'").get().n, 1);

  const newer = await call('/sync', { token: t, body: { cursor: c1, changes: { templates: [{ id: 't1', updatedAt: 20, name: 'B', deleted: true }] } } });
  assert.equal(newer.body.changes.templates[0].name, 'B');
  assert.equal(newer.body.changes.templates[0].deleted, true);
  assert.ok(newer.body.cursor > c1);

  assert.equal((await call('/sync', { token: t, body: { cursor: 0, changes: { users: [] } } })).status, 400);
  assert.equal((await call('/sync', { token: t, body: { cursor: 0, changes: { sessions: [{ id: 1 }] } } })).status, 400);
});

test('password reset via emailed code revokes old sessions', async () => {
  const old = (await call('/auth/register', { body: { email: 'reset@x.io', password: 'password1' } })).body.token;
  assert.equal((await call('/auth/forgot', { body: { email: 'nobody@x.io' } })).status, 200);
  await call('/auth/forgot', { body: { email: 'reset@x.io' } });
  const code = emails.at(-1).match(/code: (\S+)/)[1];
  assert.equal((await call('/auth/reset', { body: { token: 'wrong', password: 'newpassword' } })).status, 400);
  assert.equal((await call('/auth/reset', { body: { token: code, password: 'newpassword' } })).status, 200);
  assert.equal((await call('/auth/reset', { body: { token: code, password: 'again12345' } })).status, 400, 'single use');
  assert.equal((await call('/sync', { token: old, body: {} })).status, 401);
  assert.equal((await call('/auth/login', { body: { email: 'reset@x.io', password: 'password1' } })).status, 401);
  assert.equal((await call('/auth/login', { body: { email: 'reset@x.io', password: 'newpassword' } })).status, 200);
});

test('logout revokes the session; idle sessions expire', async () => {
  const t = (await call('/auth/register', { body: { email: 'out@x.io', password: 'password1' } })).body.token;
  assert.equal((await call('/auth/logout', { token: t })).status, 200);
  assert.equal((await call('/sync', { token: t, body: {} })).status, 401);

  const t2 = (await call('/auth/login', { body: { email: 'out@x.io', password: 'password1' } })).body.token;
  db.prepare('UPDATE sessions SET last_used = 0').run();
  assert.equal((await call('/sync', { token: t2, body: {} })).body.error, 'session_expired');
});

test('delete account removes all user data', async () => {
  const t = (await call('/auth/register', { body: { email: 'del@x.io', password: 'password1' } })).body.token;
  await call('/sync', { token: t, body: { cursor: 0, changes: { bodyweights: [{ id: 'del-b', updatedAt: 1 }] } } });
  assert.equal((await call('/account', { method: 'DELETE', token: t })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM records WHERE id = 'del-b'").get().n, 0);
  assert.equal((await call('/auth/login', { body: { email: 'del@x.io', password: 'password1' } })).status, 401);
});
