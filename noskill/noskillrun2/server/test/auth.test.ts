import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.ts';

describe('auth', () => {
  let s: Awaited<ReturnType<typeof startTestServer>>;
  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());

  test('register, me, login, logout', async () => {
    const reg = await s.call('POST', '/auth/register', { email: 'A@Example.com', password: 'password123' });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.email, 'a@example.com');
    const me = await s.call('GET', '/me', undefined, reg.body.token);
    assert.equal(me.body.user.email, 'a@example.com');

    const bad = await s.call('POST', '/auth/login', { email: 'a@example.com', password: 'wrong-password' });
    assert.equal(bad.status, 401);
    const login = await s.call('POST', '/auth/login', { email: 'a@example.com', password: 'password123' });
    assert.equal(login.status, 200);

    await s.call('POST', '/auth/logout', {}, login.body.token);
    assert.equal((await s.call('GET', '/me', undefined, login.body.token)).status, 401);
    // The other session is still valid.
    assert.equal((await s.call('GET', '/me', undefined, reg.body.token)).status, 200);
  });

  test('passwords are not stored in plain text', async () => {
    await s.register('plain@example.com', 'supersecret1');
    const row = s.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('plain@example.com') as { password_hash: string };
    assert.ok(row.password_hash.startsWith('scrypt$'));
    assert.ok(!row.password_hash.includes('supersecret1'));
  });

  test('rejects invalid input and duplicate email', async () => {
    assert.equal((await s.call('POST', '/auth/register', { email: 'nope', password: 'password123' })).status, 400);
    assert.equal((await s.call('POST', '/auth/register', { email: 'x@example.com', password: 'short' })).status, 400);
    await s.register('dup@example.com');
    assert.equal((await s.call('POST', '/auth/register', { email: 'dup@example.com', password: 'password123' })).status, 409);
  });

  test('forgot + reset password revokes sessions and token is single use', async () => {
    const token = await s.register('reset@example.com', 'oldpassword');
    const before = s.mailer.sent.length;
    assert.equal((await s.call('POST', '/auth/forgot-password', { email: 'reset@example.com' })).status, 200);
    assert.equal(s.mailer.sent.length, before + 1);
    const mail = s.mailer.sent.at(-1)!;
    const resetToken = /token=([^\s]+)/.exec(mail.text)![1];

    // Unknown email gets the same answer and no email.
    assert.equal((await s.call('POST', '/auth/forgot-password', { email: 'ghost@example.com' })).status, 200);
    assert.equal(s.mailer.sent.length, before + 1);

    const r = await s.call('POST', '/auth/reset-password', { token: decodeURIComponent(resetToken), password: 'newpassword' });
    assert.equal(r.status, 200);
    assert.equal((await s.call('GET', '/me', undefined, token)).status, 401);
    assert.equal((await s.call('POST', '/auth/login', { email: 'reset@example.com', password: 'oldpassword' })).status, 401);
    assert.equal((await s.call('POST', '/auth/login', { email: 'reset@example.com', password: 'newpassword' })).status, 200);
    const again = await s.call('POST', '/auth/reset-password', { token: decodeURIComponent(resetToken), password: 'another-pass' });
    assert.equal(again.status, 400);
  });

  test('change password revokes other sessions', async () => {
    const t1 = await s.register('change@example.com', 'password123');
    const t2 = (await s.call('POST', '/auth/login', { email: 'change@example.com', password: 'password123' })).body.token;
    const r = await s.call('POST', '/auth/change-password', { currentPassword: 'password123', newPassword: 'password456' }, t1);
    assert.equal(r.status, 200);
    assert.equal((await s.call('GET', '/me', undefined, t1)).status, 200);
    assert.equal((await s.call('GET', '/me', undefined, t2)).status, 401);
  });

  test('sessions expire after inactivity', async () => {
    const token = await s.register('idle@example.com');
    s.db.prepare('UPDATE sessions SET last_used_at = ?').run(Date.now() - s.config.sessionIdleMs - 1000);
    assert.equal((await s.call('GET', '/me', undefined, token)).status, 401);
  });

  test('mock provider sign-in works only when enabled', async () => {
    const r = await s.call('POST', '/auth/oauth/mock', { provider: 'google', email: 'g@example.com' });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.provider, 'google');
    const prod = await startTestServer({ mockProviders: false });
    assert.equal((await prod.call('POST', '/auth/oauth/mock', { provider: 'google', email: 'g@example.com' })).status, 404);
    await prod.close();
  });

  test('data endpoints require auth', async () => {
    assert.equal((await s.call('POST', '/sync', { cursor: 0, changes: [] })).status, 401);
    assert.equal((await s.call('GET', '/account/export')).status, 401);
    assert.equal((await s.call('DELETE', '/account')).status, 401);
    assert.equal((await s.call('GET', '/me', undefined, 'forged-token')).status, 401);
  });
});
