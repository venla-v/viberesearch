import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp, type Mailer } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { openDatabase } from '../src/db.ts';

const sent: { to: string; text: string }[] = [];
const mailer: Mailer = { send: (to, _s, text) => { sent.push({ to, text }); } };
const config: Config = {
  port: 0, databasePath: ':memory:', encryptionKey: randomBytes(32), corsOrigins: ['http://localhost:8081'],
  sessionIdleMs: 86_400_000, sessionMaxMs: 10 * 86_400_000, mockOAuth: true, mailer: 'console',
  appUrl: 'http://localhost:8081', production: false, authRateLimit: 1000,
};
const db = openDatabase(':memory:');
let server: Server;
let base = '';

before(async () => {
  server = createServer(createApp(config, db, mailer));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); db.close(); });

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const workout = (name: string) => ({ id: 'w1', name, startedAt: 1, endedAt: 2, exercises: [] });

test('register, login, me, logout', async () => {
  const reg = await call('POST', '/auth/register', { email: 'A@Example.com', password: 'longpassword' });
  assert.equal(reg.status, 200);
  assert.equal(reg.body.user.email, 'a@example.com');
  assert.equal((await call('POST', '/auth/register', { email: 'a@example.com', password: 'longpassword' })).status, 409);
  assert.equal((await call('POST', '/auth/login', { email: 'a@example.com', password: 'wrongpassword' })).status, 401);
  const login = await call('POST', '/auth/login', { email: 'a@example.com', password: 'longpassword' });
  assert.equal(login.status, 200);
  assert.equal((await call('GET', '/me', undefined, login.body.token)).status, 200);
  assert.equal((await call('POST', '/auth/logout', {}, login.body.token)).status, 200);
  assert.equal((await call('GET', '/me', undefined, login.body.token)).status, 401);
});

test('passwords are not stored in plain text and data is encrypted at rest', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'enc@example.com', password: 'supersecret1' });
  await call('POST', '/sync', { since: 0, changes: [{ collection: 'workouts', id: 'w1', baseRev: 0, updatedAt: 1, data: workout('Secret Leg Day') }] }, body.token);
  const user: any = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('enc@example.com');
  assert.ok(!user.password_hash.includes('supersecret1'));
  const rec: any = db.prepare('SELECT data FROM records WHERE user_id = ?').get(body.user.id);
  assert.ok(!Buffer.from(rec.data).toString('latin1').includes('Secret Leg Day'));
});

test('sync round trip between two devices, and users only see their own data', async () => {
  const { body: { token } } = await call('POST', '/auth/register', { email: 'sync@example.com', password: 'longpassword' });
  const { body: { token: device2 } } = await call('POST', '/auth/login', { email: 'sync@example.com', password: 'longpassword' });
  const push = await call('POST', '/sync', { since: 0, changes: [{ collection: 'workouts', id: 'w1', baseRev: 0, updatedAt: 10, data: workout('Push') }] }, token);
  assert.equal(push.status, 200);
  assert.equal(push.body.changes.length, 1);
  const pull = await call('POST', '/sync', { since: 0, changes: [] }, device2);
  assert.equal(pull.body.changes[0].data.name, 'Push');
  const rev = pull.body.changes[0].rev;

  // Both devices edit the same workout; device 2 syncs second → conflict copy, nothing lost.
  await call('POST', '/sync', { since: rev, changes: [{ collection: 'workouts', id: 'w1', baseRev: rev, updatedAt: 20, data: workout('Push A') }] }, token);
  const conflict = await call('POST', '/sync', { since: rev, changes: [{ collection: 'workouts', id: 'w1', baseRev: rev, updatedAt: 21, data: workout('Push B') }] }, device2);
  assert.equal(conflict.body.conflicts.length, 1);
  const names = conflict.body.changes.map((c: any) => c.data.name).sort();
  assert.deepEqual(names, ['Push A', 'Push B (conflict copy)']);

  const { body: other } = await call('POST', '/auth/register', { email: 'other@example.com', password: 'longpassword' });
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] }, other.token)).body.changes.length, 0);
  assert.equal((await call('POST', '/sync', { since: 0, changes: [] })).status, 401);
});

test('sync rejects unknown collections', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'bad@example.com', password: 'longpassword' });
  const r = await call('POST', '/sync', { changes: [{ collection: 'users', id: 'x', data: {} }] }, body.token);
  assert.equal(r.status, 400);
});

test('password reset via emailed code revokes old sessions', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'reset@example.com', password: 'oldpassword' });
  assert.equal((await call('POST', '/auth/forgot', { email: 'nobody@example.com' })).status, 200);
  assert.equal((await call('POST', '/auth/forgot', { email: 'reset@example.com' })).status, 200);
  const mail = sent.find((m) => m.to === 'reset@example.com')!;
  const code = mail.text.split('\n')[2].trim();
  assert.equal((await call('POST', '/auth/reset', { token: 'nope', password: 'newpassword' })).status, 400);
  assert.equal((await call('POST', '/auth/reset', { token: code, password: 'newpassword' })).status, 200);
  assert.equal((await call('POST', '/auth/reset', { token: code, password: 'newpassword2' })).status, 400, 'code is single use');
  assert.equal((await call('GET', '/me', undefined, body.token)).status, 401, 'old session revoked');
  assert.equal((await call('POST', '/auth/login', { email: 'reset@example.com', password: 'newpassword' })).status, 200);
});

test('expired sessions are rejected', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'idle@example.com', password: 'longpassword' });
  db.prepare('UPDATE sessions SET last_used_at = ? WHERE user_id = ?').run(Date.now() - 2 * 86_400_000, body.user.id);
  assert.equal((await call('GET', '/me', undefined, body.token)).status, 401);
});

test('export returns the user data and account deletion removes everything', async () => {
  const { body } = await call('POST', '/auth/register', { email: 'del@example.com', password: 'longpassword' });
  await call('POST', '/sync', { since: 0, changes: [{ collection: 'bodyweights', id: 'b1', baseRev: 0, updatedAt: 1, data: { id: 'b1', date: '2026-01-01', weightKg: 80 } }] }, body.token);
  const exp = await call('GET', '/export', undefined, body.token);
  assert.equal(exp.body.records.length, 1);
  assert.equal((await call('DELETE', '/me', { password: 'wrong-password' }, body.token)).status, 401);
  assert.equal((await call('DELETE', '/me', { password: 'longpassword' }, body.token)).status, 200);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM records WHERE user_id = ?').get(body.user.id) as any).n, 0);
  assert.equal((await call('POST', '/auth/login', { email: 'del@example.com', password: 'longpassword' })).status, 401);
});

test('mock platform sign-in creates an account', async () => {
  const r = await call('POST', '/auth/oauth', { provider: 'google', idToken: 'mock:g@example.com' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.provider, 'google');
  assert.equal((await call('POST', '/auth/oauth', { provider: 'google', idToken: 'real-token' })).status, 401);
});

test('auth endpoints are rate limited', async () => {
  const limited = createApp({ ...config, authRateLimit: 2 }, db, mailer);
  const s = createServer(limited);
  await new Promise<void>((r) => s.listen(0, r));
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/auth/login`;
  const statuses = [];
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ email: 'x@example.com', password: 'whatever1' }) });
    statuses.push(res.status);
  }
  s.close();
  assert.deepEqual(statuses, [401, 401, 429]);
});

test('a skipped client change gets the server version back even if already pulled', async () => {
  const { body: { token } } = await call('POST', '/auth/register', { email: 'skip@example.com', password: 'longpassword' });
  const a = await call('POST', '/sync', { since: 0, changes: [{ collection: 'workouts', id: 'w1', baseRev: 0, updatedAt: 1, data: workout('One') }] }, token);
  const r1 = a.body.rev;
  await call('POST', '/sync', { since: r1, changes: [{ collection: 'workouts', id: 'w1', baseRev: r1, updatedAt: 2, data: workout('Two') }] }, token);
  // A stale delete (baseRev r1) arrives after the client already pulled rev r1+1.
  const res = await call('POST', '/sync', { since: r1 + 1, changes: [{ collection: 'workouts', id: 'w1', baseRev: r1, updatedAt: 3, deleted: true }] }, token);
  assert.equal(res.body.changes.length, 1);
  assert.equal(res.body.changes[0].data.name, 'Two');
});
