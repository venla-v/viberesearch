import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => {
  t = await testApp();
});
afterAll(() => t.close());

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('registration and login (FR-31, NFR-19)', () => {
  it('requires consent and a valid password', async () => {
    const r1 = await t.app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'a@example.com', password: 'longenough', consent: false } });
    expect(r1.json()).toEqual({ error: 'consent_required' });
    const r2 = await t.app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'a@example.com', password: 'short', consent: true } });
    expect(r2.statusCode).toBe(400);
    const r3 = await t.app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'not-an-email', password: 'longenough', consent: true } });
    expect(r3.statusCode).toBe(400);
  });

  it('registers, stores a hash (never the password) and logs in', async () => {
    const u = await t.register('Mixed.Case@Example.com', 'my secret password');
    const [row] = await t.db.query<{ email: string; password_hash: string }>('SELECT email, password_hash FROM users WHERE id = $1', [u.user.id]);
    expect(row!.email).toBe('mixed.case@example.com');
    expect(row!.password_hash).toMatch(/^scrypt\$/);
    expect(row!.password_hash).not.toContain('my secret password');

    const dup = await t.app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'mixed.case@example.com', password: 'whatever123', consent: true } });
    expect(dup.statusCode).toBe(409);

    const ok = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'MIXED.case@example.com', password: 'my secret password' } });
    expect(ok.statusCode).toBe(200);
    const me = await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(ok.json().accessToken) });
    expect(me.json()).toMatchObject({ email: 'mixed.case@example.com', hasPassword: true });

    const bad = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'mixed.case@example.com', password: 'wrong password' } });
    expect(bad.statusCode).toBe(401);
    const unknown = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'nobody@example.com', password: 'wrong password' } });
    expect(unknown.json()).toEqual(bad.json()); // no account enumeration
  });
});

describe('authorisation (NFR-21)', () => {
  it('rejects requests without a valid token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/v1/me' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer('garbage') })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'POST', url: '/v1/sync', payload: { deviceId: 'x', cursor: 0, changes: [] } })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me/export' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'DELETE', url: '/v1/me' })).statusCode).toBe(401);
  });
});

describe('sessions (NFR-22)', () => {
  it('rotates refresh tokens and revokes the session when an old one is reused', async () => {
    const u = await t.register();
    const r1 = await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: u.refreshToken } });
    expect(r1.statusCode).toBe(200);
    const next = r1.json();
    expect(next.refreshToken).not.toBe(u.refreshToken);
    // Reusing the old token revokes the whole session
    const reuse = await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: u.refreshToken } });
    expect(reuse.statusCode).toBe(401);
    const after = await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: next.refreshToken } });
    expect(after.statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(next.accessToken) })).statusCode).toBe(401);
  });

  it('logout revokes the session immediately', async () => {
    const u = await t.register();
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: bearer(u.accessToken) })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(u.accessToken) })).statusCode).toBe(401);
  });

  it('expires sessions after inactivity', async () => {
    const u = await t.register();
    await t.db.query("UPDATE sessions SET last_used_at = now() - interval '31 days' WHERE user_id = $1", [u.user.id]);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(u.accessToken) })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: u.refreshToken } })).statusCode).toBe(401);
  });

  it('password change revokes other sessions', async () => {
    const u = await t.register();
    const other = (await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: u.email, password: u.password } })).json();
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/password/change',
      headers: bearer(u.accessToken),
      payload: { currentPassword: u.password, newPassword: 'a brand new password' },
    });
    expect(res.statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(u.accessToken) })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(other.accessToken) })).statusCode).toBe(401);
  });
});

describe('password reset (FR-32)', () => {
  it('emails a one-time code that resets the password and signs out everywhere', async () => {
    const u = await t.register();
    const unknown = await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: 'ghost@example.com' } });
    expect(unknown.statusCode).toBe(202);
    expect(t.mails.find((m) => m.to === 'ghost@example.com')).toBeUndefined();

    await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: u.email } });
    const mail = t.mails.find((m) => m.to === u.email)!;
    const code = /code is (\d{8})/.exec(mail.text)![1]!;

    const wrong = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { email: u.email, code: code === '00000000' ? '11111111' : '00000000', newPassword: 'reset password 1' } });
    expect(wrong.statusCode).toBe(400);
    const ok = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { email: u.email, code, newPassword: 'reset password 1' } });
    expect(ok.statusCode).toBe(200);
    const again = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { email: u.email, code, newPassword: 'reset password 2' } });
    expect(again.statusCode).toBe(400); // single use
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: bearer(u.accessToken) })).statusCode).toBe(401);
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: u.email, password: 'reset password 1' } });
    expect(login.statusCode).toBe(200);
  });

  it('locks a code after too many wrong attempts', async () => {
    const u = await t.register();
    await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: u.email } });
    const code = /code is (\d{8})/.exec(t.mails.filter((m) => m.to === u.email).pop()!.text)![1]!;
    const wrongCode = code === '12345678' ? '87654321' : '12345678';
    for (let i = 0; i < 5; i++) {
      await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { email: u.email, code: wrongCode, newPassword: 'whatever pass' } });
    }
    const res = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { email: u.email, code, newPassword: 'whatever pass' } });
    expect(res.statusCode).toBe(400);
  });
});

describe('Sign in with Apple / Google (NFR-20)', () => {
  it('creates an account after consent and signs in again by subject', async () => {
    const token = await t.idToken('apple', { sub: 'apple-user-1', email: 'apple1@example.com', email_verified: 'true' });
    const noConsent = await t.app.inject({ method: 'POST', url: '/v1/auth/oauth', payload: { provider: 'apple', idToken: token } });
    expect(noConsent.json()).toEqual({ error: 'consent_required' });
    const created = await t.app.inject({ method: 'POST', url: '/v1/auth/oauth', payload: { provider: 'apple', idToken: token, consent: true } });
    expect(created.statusCode).toBe(200);
    const again = await t.app.inject({ method: 'POST', url: '/v1/auth/oauth', payload: { provider: 'apple', idToken: token } });
    expect(again.json().user.id).toBe(created.json().user.id);
  });

  it('links Google to an existing account with the same verified email', async () => {
    const u = await t.register('linkme@example.com');
    const token = await t.idToken('google', { sub: 'g-1', email: 'LinkMe@example.com', email_verified: true });
    const res = await t.app.inject({ method: 'POST', url: '/v1/auth/oauth', payload: { provider: 'google', idToken: token } });
    expect(res.json().user.id).toBe(u.user.id);
  });

  it('rejects tokens for the wrong audience or with a bad signature', async () => {
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ sub: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client-id')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('not the provider key at all 1234567890'));
    const r = await t.app.inject({ method: 'POST', url: '/v1/auth/oauth', payload: { provider: 'google', idToken: forged, consent: true } });
    expect(r.statusCode).toBe(401);
  });
});

describe('transport security (NFR-17)', () => {
  it('rejects plain HTTP when REQUIRE_HTTPS is set, and sends HSTS', async () => {
    const strict = await (await import('./helpers')).testApp({ REQUIRE_HTTPS: 'true', TRUST_PROXY: 'true' });
    const plain = await strict.app.inject({ method: 'GET', url: '/v1/me' });
    expect(plain.statusCode).toBe(403);
    const viaProxy = await strict.app.inject({ method: 'GET', url: '/v1/me', headers: { 'x-forwarded-proto': 'https' } });
    expect(viaProxy.statusCode).toBe(401);
    expect(viaProxy.headers['strict-transport-security']).toContain('max-age=31536000');
    await strict.close();
  });
});
