import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

let server, base, sentEmails;

before(async () => {
  sentEmails = [];
  const app = createApp({ dbPath: ':memory:', sendEmail: (m) => sentEmails.push(m) });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (method, path, body, token) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const signup = async (email) => (await call('POST', '/auth/signup', { email, password: 'correct horse 1' })).body.token;

test('signup rejects short password and bad email', async () => {
  assert.equal((await call('POST', '/auth/signup', { email: 'a@b.fi', password: 'short' })).status, 400);
  assert.equal((await call('POST', '/auth/signup', { email: 'nope', password: 'longenough1' })).status, 400);
});

test('signup, login, duplicate email', async () => {
  const token = await signup('Dup@Example.com');
  assert.ok(token);
  assert.equal((await call('POST', '/auth/signup', { email: 'dup@example.com', password: 'whatever12' })).status, 409);
  assert.equal((await call('POST', '/auth/login', { email: 'dup@example.com', password: 'wrong-pass' })).status, 401);
  const ok = await call('POST', '/auth/login', { email: 'dup@example.com', password: 'correct horse 1' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);
});

test('sync requires auth', async () => {
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] })).status, 401);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, 'bogus')).status, 401);
});

test('sync pushes and pulls, isolated per user, last write wins', async () => {
  const a = await signup('a@example.com');
  const b = await signup('b@example.com');
  const rec = { kind: 'sessions', id: 's1', updatedAt: 100, deleted: false, data: { name: 'Leg day' } };
  const r1 = await call('POST', '/sync', { since: 0, changes: [rec] }, a);
  assert.equal(r1.status, 200);
  assert.deepEqual(r1.body.changes.map((c) => c.id), ['s1']);

  // older write is ignored, newer wins
  await call('POST', '/sync', { since: 0, changes: [{ ...rec, updatedAt: 50, data: { name: 'old' } }] }, a);
  const r2 = await call('POST', '/sync', { since: 0, changes: [] }, a);
  assert.equal(r2.body.changes[0].data.name, 'Leg day');
  await call('POST', '/sync', { since: 0, changes: [{ ...rec, updatedAt: 200, data: { name: 'new' } }] }, a);
  const r3 = await call('POST', '/sync', { since: r1.body.cursor, changes: [] }, a);
  assert.deepEqual(r3.body.changes.map((c) => c.data.name), ['new']);

  // user b sees nothing of user a
  const rb = await call('POST', '/sync', { since: 0, changes: [] }, b);
  assert.deepEqual(rb.body.changes, []);
});

test('sync rejects malformed changes', async () => {
  const t = await signup('bad@example.com');
  const r = await call('POST', '/sync', { since: 0, changes: [{ kind: 'users', id: 'x', updatedAt: 1, data: {} }] }, t);
  assert.equal(r.status, 400);
});

test('logout revokes the token', async () => {
  const t = await signup('out@example.com');
  assert.equal((await call('POST', '/auth/logout', {}, t)).status, 200);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, t)).status, 401);
});

test('password reset via emailed code revokes old sessions', async () => {
  const old = await signup('reset@example.com');
  const f = await call('POST', '/auth/forgot', { email: 'reset@example.com' });
  assert.equal(f.status, 200);
  // unknown emails get the same answer (no account enumeration)
  assert.equal((await call('POST', '/auth/forgot', { email: 'ghost@example.com' })).status, 200);
  const mail = sentEmails.find((m) => m.to === 'reset@example.com');
  const code = mail.text.match(/\b(\d{6})\b/)[1];
  assert.equal((await call('POST', '/auth/reset', { email: 'reset@example.com', code: '000000', password: 'brand new pass' })).status, 400);
  const r = await call('POST', '/auth/reset', { email: 'reset@example.com', code, password: 'brand new pass' });
  assert.equal(r.status, 200);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, old)).status, 401);
  assert.equal((await call('POST', '/auth/login', { email: 'reset@example.com', password: 'brand new pass' })).status, 200);
  // code is single-use
  assert.equal((await call('POST', '/auth/reset', { email: 'reset@example.com', code, password: 'another pass1' })).status, 400);
});

test('delete account removes user and data', async () => {
  const t = await signup('gone@example.com');
  await call('POST', '/sync', { since: 0, changes: [{ kind: 'bodyweights', id: 'b1', updatedAt: 1, data: { kg: 80 } }] }, t);
  assert.equal((await call('DELETE', '/account', null, t)).status, 200);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, t)).status, 401);
  assert.equal((await call('POST', '/auth/login', { email: 'gone@example.com', password: 'correct horse 1' })).status, 401);
  // email can be reused with an empty account
  const t2 = await signup('gone@example.com');
  assert.deepEqual((await call('POST', '/sync', { since: 0, changes: [] }, t2)).body.changes, []);
});

test('login is throttled after repeated failures', async () => {
  await signup('brute@example.com');
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/auth/login', { email: 'brute@example.com', password: 'nope nope' });
  assert.equal(last.status, 429);
});
