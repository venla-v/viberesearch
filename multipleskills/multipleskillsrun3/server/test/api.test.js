import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';

let base, server, db, clock = Date.now();
const mails = [];

before(async () => {
  ({ server, db } = createApp({
    dataKey: crypto.randomBytes(32).toString('hex'),
    sendMail: async (to, subject, text) => mails.push({ to, text }),
    authRateLimit: 1000,
    now: () => clock,
  }));
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('register, login, logout and session checks', async () => {
  assert.equal((await call('POST', '/auth/register', { email: 'bad', password: 'longenough' })).status, 400);
  assert.equal((await call('POST', '/auth/register', { email: 'a@x.io', password: 'short' })).status, 400);
  const r = await call('POST', '/auth/register', { email: 'A@x.io', password: 'password1' });
  assert.equal(r.status, 200);
  assert.equal(r.body.email, 'a@x.io');
  assert.equal((await call('POST', '/auth/register', { email: 'a@x.io', password: 'password1' })).status, 409);
  assert.equal((await call('POST', '/auth/login', { email: 'a@x.io', password: 'wrong' })).status, 401);
  const l = await call('POST', '/auth/login', { email: 'a@x.io', password: 'password1' });
  assert.equal((await call('GET', '/me', null, l.body.token)).body.email, 'a@x.io');
  assert.equal((await call('GET', '/me')).status, 401);
  await call('POST', '/auth/logout', {}, l.body.token);
  assert.equal((await call('GET', '/me', null, l.body.token)).status, 401);
  // Passwords are hashed, never stored as plain text.
  assert.match(db.prepare('SELECT pw_hash FROM users').get().pw_hash, /^scrypt\$/);
});

test('sessions expire after inactivity', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'idle@x.io', password: 'password1' });
  clock += 31 * 24 * 3600 * 1000;
  assert.equal((await call('GET', '/me', null, body.token)).status, 401);
});

test('password reset by emailed code revokes sessions', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'r@x.io', password: 'password1' });
  assert.equal((await call('POST', '/auth/forgot', { email: 'nobody@x.io' })).status, 200);
  await call('POST', '/auth/forgot', { email: 'r@x.io' });
  const code = /code is (\w+)/.exec(mails.at(-1).text)[1];
  assert.equal((await call('POST', '/auth/reset', { code: 'WRONG', password: 'newpassword' })).status, 400);
  assert.equal((await call('POST', '/auth/reset', { code, password: 'newpassword' })).status, 200);
  assert.equal((await call('GET', '/me', null, body.token)).status, 401);
  assert.equal((await call('POST', '/auth/reset', { code, password: 'again12345' })).status, 400); // single use
  assert.equal((await call('POST', '/auth/login', { email: 'r@x.io', password: 'newpassword' })).status, 200);
});

test('sync: push, pull, last-writer-wins, isolation, encryption at rest, account deletion', async () => {
  const a = (await call('POST', '/auth/register', { email: 's1@x.io', password: 'password1' })).body.token;
  const b = (await call('POST', '/auth/register', { email: 's2@x.io', password: 'password1' })).body.token;
  const w = { type: 'workout', id: 'w1', updatedAt: 100, deleted: false, data: { note: 'secret squat day' } };

  const first = await call('POST', '/sync', { since: 0, changes: [w] }, a);
  assert.equal(first.body.cursor, 1);
  assert.equal(first.body.records[0].data.note, 'secret squat day');
  assert.doesNotMatch(db.prepare('SELECT data FROM records').get().data, /secret/);

  // Second device pulls everything
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, a)).body.records.length, 1);
  // Older edit loses and gets the winning copy back even with an up-to-date cursor
  const stale = await call('POST', '/sync', { since: 1, changes: [{ ...w, updatedAt: 50, data: { note: 'old' } }] }, a);
  assert.equal(stale.body.records[0].data.note, 'secret squat day');
  // Newer edit wins
  const newer = await call('POST', '/sync', { since: 1, changes: [{ ...w, updatedAt: 200, deleted: true, data: null }] }, a);
  assert.equal(newer.body.records[0].deleted, true);
  assert.equal(newer.body.cursor, 2);

  // Users only see their own data
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, b)).body.records.length, 0);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [{ type: 'evil', id: 'x', updatedAt: 1 }] }, b)).status, 400);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] })).status, 401);

  assert.equal((await call('DELETE', '/account', null, a)).status, 200);
  assert.equal((await call('GET', '/me', null, a)).status, 401);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM records").get().n, 0);
  assert.equal((await call('POST', '/auth/login', { email: 's1@x.io', password: 'password1' })).status, 401);
});

test('auth endpoints are rate limited', async () => {
  const { server: s } = createApp({ dataKey: crypto.randomBytes(32).toString('hex'), sendMail: async () => {}, authRateLimit: 2 });
  await new Promise((r) => s.listen(0, r));
  const url = `http://localhost:${s.address().port}/auth/login`;
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await fetch(url, { method: 'POST', body: '{}' })).status);
  s.close();
  assert.deepEqual(statuses, [401, 401, 429]);
});
