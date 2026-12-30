import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';

let base, server, mails, clock, db;
beforeEach(async () => {
  server?.closeAllConnections(); server?.close();
  mails = []; clock = 1_000_000;
  const made = createApp({ dbPath: ':memory:', dataKey: randomBytes(32), sendMail: (to, s, body) => mails.push({ to, body }),
    sessionIdleMs: 1000, now: () => clock });
  db = made.db;
  server = made.app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});

const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const register = async (email = 'a@example.com') => (await call('POST', '/auth/register', { email, password: 'password1' })).body.token;
const w = (id, updatedAt, extra = {}) => ({ kind: 'workouts', record: { id, updatedAt, ...extra } });

test('register validates input and rejects duplicates', async () => {
  assert.equal((await call('POST', '/auth/register', { email: 'bad', password: 'password1' })).status, 400);
  assert.equal((await call('POST', '/auth/register', { email: 'a@example.com', password: 'short' })).status, 400);
  await register();
  assert.equal((await call('POST', '/auth/register', { email: 'A@example.com', password: 'password1' })).status, 409);
});

test('login works with the right password only', async () => {
  await register();
  assert.equal((await call('POST', '/auth/login', { email: 'a@example.com', password: 'wrongpass' })).status, 401);
  assert.ok((await call('POST', '/auth/login', { email: 'a@example.com', password: 'password1' })).body.token);
});

test('passwords and records are not stored in plain text', async () => {
  const t = await register();
  await call('POST', '/sync', { cursor: 0, changes: [w('1', 5, { notes: 'secret-note' })] }, t);
  assert.ok(!db.prepare('SELECT pw FROM users').get().pw.includes('password1'));
  assert.ok(!Buffer.from(db.prepare('SELECT data FROM records').get().data).toString().includes('secret-note'));
});

test('sync requires auth and users only see their own data', async () => {
  assert.equal((await call('POST', '/sync', { cursor: 0, changes: [] })).status, 401);
  const a = await register('a@example.com');
  const b = await register('b@example.com');
  await call('POST', '/sync', { cursor: 0, changes: [w('1', 5)] }, a);
  assert.deepEqual((await call('POST', '/sync', { cursor: 0, changes: [] }, b)).body.changes, []);
});

test('sync is last-write-wins per record and returns changes since cursor', async () => {
  const t = await register();
  const r1 = await call('POST', '/sync', { cursor: 0, changes: [w('1', 5, { v: 'new' }), w('2', 1)] }, t);
  assert.equal(r1.body.changes.length, 2);
  // An older edit from another device does not overwrite the newer one.
  const r2 = await call('POST', '/sync', { cursor: r1.body.cursor, changes: [w('1', 3, { v: 'old' })] }, t);
  assert.deepEqual(r2.body.changes, []);
  const r3 = await call('POST', '/sync', { cursor: r1.body.cursor, changes: [w('2', 9, { deleted: true })] }, t);
  assert.deepEqual(r3.body.changes.map((c) => c.record), [{ id: '2', updatedAt: 9, deleted: true }]);
  const all = await call('POST', '/sync', { cursor: 0, changes: [] }, t);
  assert.equal(all.body.changes.find((c) => c.record.id === '1').record.v, 'new');
});

test('sync rejects invalid kinds', async () => {
  const t = await register();
  assert.equal((await call('POST', '/sync', { cursor: 0, changes: [{ kind: 'users', record: { id: 'x', updatedAt: 1 } }] }, t)).status, 400);
});

test('sessions expire after inactivity and logout revokes them', async () => {
  const t = await register();
  clock += 2000;
  assert.equal((await call('GET', '/export', null, t)).status, 401);
  const t2 = (await call('POST', '/auth/login', { email: 'a@example.com', password: 'password1' })).body.token;
  await call('POST', '/auth/logout', {}, t2);
  assert.equal((await call('GET', '/export', null, t2)).status, 401);
});

test('password reset by emailed code revokes old sessions', async () => {
  const t = await register();
  const r = await call('POST', '/auth/forgot', { email: 'nobody@example.com' });
  assert.equal(r.status, 200); assert.equal(mails.length, 0);
  await call('POST', '/auth/forgot', { email: 'a@example.com' });
  const code = mails[0].body.match(/code is (\w+)/)[1];
  assert.equal((await call('POST', '/auth/reset', { code: 'WRONG', password: 'newpassword' })).status, 400);
  assert.equal((await call('POST', '/auth/reset', { code, password: 'newpassword' })).status, 200);
  assert.equal((await call('GET', '/export', null, t)).status, 401);
  assert.equal((await call('POST', '/auth/login', { email: 'a@example.com', password: 'newpassword' })).status, 200);
  assert.equal((await call('POST', '/auth/reset', { code, password: 'another1' })).status, 400); // single use
});

test('export returns all data and account deletion removes everything', async () => {
  const t = await register();
  await call('POST', '/sync', { cursor: 0, changes: [w('1', 5)] }, t);
  assert.equal((await call('GET', '/export', null, t)).body.records.length, 1);
  assert.equal((await call('DELETE', '/account', null, t)).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  assert.equal((await call('POST', '/auth/login', { email: 'a@example.com', password: 'password1' })).status, 401);
});

test('login is throttled after repeated failures', async () => {
  await register();
  for (let i = 0; i < 10; i++) await call('POST', '/auth/login', { email: 'a@example.com', password: 'wrongpass' });
  assert.equal((await call('POST', '/auth/login', { email: 'a@example.com', password: 'password1' })).status, 429);
});

after(() => { server?.closeAllConnections(); server?.close(); });
