import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.ts';

type Server = Awaited<ReturnType<typeof startTestServer>>;

let srv: Server;
before(async () => {
  srv = await startTestServer();
});
after(() => srv.close());

async function register(email: string, password = 'password123') {
  const r = await srv.call('POST', '/auth/register', { email, password });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token as string;
}

const session = (id: string, name: string, updatedAt = 1000) => ({
  collection: 'sessions',
  id,
  updatedAt,
  deleted: false,
  data: { id, name, startedAt: 1, endedAt: 2, createdAt: 1, updatedAt, exercises: [] },
});

describe('auth', () => {
  test('register, login, me, logout', async () => {
    const token = await register('Alice@Example.com');
    assert.equal((await srv.call('GET', '/me', undefined, token)).body.user.email, 'alice@example.com');
    assert.equal((await srv.call('POST', '/auth/register', { email: 'alice@example.com', password: 'password123' })).status, 409);
    assert.equal((await srv.call('POST', '/auth/login', { email: 'alice@example.com', password: 'nope' })).status, 401);
    const login = await srv.call('POST', '/auth/login', { email: 'alice@example.com', password: 'password123' });
    assert.equal(login.status, 200);
    assert.equal((await srv.call('POST', '/auth/logout', undefined, login.body.token)).status, 200);
    assert.equal((await srv.call('GET', '/me', undefined, login.body.token)).status, 401);
    assert.equal((await srv.call('GET', '/me', undefined, token)).status, 200);
  });

  test('rejects weak passwords and bad emails', async () => {
    assert.equal((await srv.call('POST', '/auth/register', { email: 'x@y.z', password: 'short' })).status, 400);
    assert.equal((await srv.call('POST', '/auth/register', { email: 'not-an-email', password: 'password123' })).status, 400);
  });

  test('requires auth for data endpoints', async () => {
    assert.equal((await srv.call('POST', '/sync', { cursor: 0, changes: [] })).status, 401);
    assert.equal((await srv.call('POST', '/sync', { cursor: 0, changes: [] }, 'garbage')).status, 401);
  });

  test('password reset by emailed code revokes old sessions (FR-32, NFR-22)', async () => {
    const oldToken = await register('reset@example.com', 'oldpassword');
    assert.equal((await srv.call('POST', '/auth/forgot', { email: 'unknown@example.com' })).status, 200);
    assert.equal(srv.mailer.sent.length, 0); // no email for unknown accounts, same response
    assert.equal((await srv.call('POST', '/auth/forgot', { email: 'reset@example.com' })).status, 200);
    const mail = srv.mailer.sent.at(-1)!;
    const code = /code is: (\w+)/.exec(mail.text)![1];
    assert.equal(
      (await srv.call('POST', '/auth/reset', { email: 'reset@example.com', code: 'WRONG123', password: 'newpassword' })).status,
      400,
    );
    const r = await srv.call('POST', '/auth/reset', { email: 'reset@example.com', code: code.toLowerCase(), password: 'newpassword' });
    assert.equal(r.status, 200);
    assert.equal((await srv.call('GET', '/me', undefined, oldToken)).status, 401);
    assert.equal((await srv.call('POST', '/auth/login', { email: 'reset@example.com', password: 'newpassword' })).status, 200);
    // Code is single-use.
    assert.equal((await srv.call('POST', '/auth/reset', { email: 'reset@example.com', code, password: 'another1234' })).status, 400);
  });

  test('mock social sign-in creates or links an account (NFR-20 stand-in)', async () => {
    const r = await srv.call('POST', '/auth/oauth', { provider: 'google', idToken: 'mock:gina@example.com' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.user.providers, ['google']);
    const again = await srv.call('POST', '/auth/oauth', { provider: 'google', idToken: 'mock:gina@example.com' });
    assert.equal(again.body.user.id, r.body.user.id);
    assert.equal((await srv.call('POST', '/auth/oauth', { provider: 'google', idToken: 'forged' })).status, 401);
  });
});

describe('sync', () => {
  test('push, pull on a second device, and user isolation (NFR-21, NFR-31)', async () => {
    const a = await register('sync-a@example.com');
    const b = await register('sync-b@example.com');
    const push = await srv.call('POST', '/sync', { cursor: 0, changes: [session('w1', 'Push day')] }, a);
    assert.equal(push.status, 200);
    assert.equal(push.body.records.length, 1);
    assert.equal(push.body.records[0].rev, 1);
    // Second device of A pulls everything.
    const login = await srv.call('POST', '/auth/login', { email: 'sync-a@example.com', password: 'password123' });
    const pull = await srv.call('POST', '/sync', { cursor: 0, changes: [] }, login.body.token);
    assert.equal(pull.body.records[0].data.name, 'Push day');
    // User B sees nothing of A's.
    const other = await srv.call('POST', '/sync', { cursor: 0, changes: [] }, b);
    assert.equal(other.body.records.length, 0);
    // B cannot overwrite A's record by guessing the id: it lands in B's own namespace.
    await srv.call('POST', '/sync', { cursor: 0, changes: [session('w1', 'Hacked')] }, b);
    const again = await srv.call('POST', '/sync', { cursor: 0, changes: [] }, a);
    assert.equal(again.body.records[0].data.name, 'Push day');
  });

  test('incremental cursor returns only newer changes', async () => {
    const t = await register('cursor@example.com');
    const r1 = await srv.call('POST', '/sync', { cursor: 0, changes: [session('x1', 'One')] }, t);
    const r2 = await srv.call('POST', '/sync', { cursor: r1.body.cursor, changes: [] }, t);
    assert.equal(r2.body.records.length, 0);
    await srv.call('POST', '/sync', { cursor: r1.body.cursor, changes: [session('x2', 'Two')] }, t);
    const r3 = await srv.call('POST', '/sync', { cursor: r1.body.cursor, changes: [] }, t);
    assert.deepEqual(
      r3.body.records.map((r: any) => r.id),
      ['x2'],
    );
  });

  test('concurrent workout edits on two devices keep both (NFR-14)', async () => {
    const t = await register('conflict@example.com');
    const first = await srv.call('POST', '/sync', { cursor: 0, changes: [session('c1', 'Legs')] }, t);
    const rev = first.body.records[0].rev;
    // Device 1 edits (based on rev)…
    await srv.call('POST', '/sync', { cursor: first.body.cursor, changes: [{ ...session('c1', 'Legs (device 1)', 2000), baseRev: rev }] }, t);
    // …device 2 also edits from the same base.
    const r = await srv.call(
      'POST',
      '/sync',
      { cursor: first.body.cursor, changes: [{ ...session('c1', 'Legs (device 2)', 3000), baseRev: rev }] },
      t,
    );
    assert.equal(r.body.conflicts, 1);
    const names = r.body.records.map((x: any) => x.data.name).sort();
    assert.deepEqual(names, ['Legs (device 1)', 'Legs (device 2) (conflict copy)']);
  });

  test('data is encrypted at rest (NFR-18)', async () => {
    const t = await register('enc@example.com');
    await srv.call('POST', '/sync', { cursor: 0, changes: [session('e1', 'VerySecretWorkoutName')] }, t);
    const rows = srv.db.prepare('SELECT data_enc FROM records').all() as { data_enc: string }[];
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => !r.data_enc.includes('VerySecretWorkoutName')));
  });

  test('rejects malformed sync input', async () => {
    const t = await register('bad@example.com');
    assert.equal((await srv.call('POST', '/sync', { cursor: -1, changes: [] }, t)).status, 400);
    assert.equal((await srv.call('POST', '/sync', { cursor: 0, changes: [{ collection: 'nope' }] }, t)).status, 400);
  });
});

describe('account', () => {
  test('export and delete account with all data (FR-35, NFR-24)', async () => {
    const t = await register('delete-me@example.com');
    await srv.call('POST', '/sync', { cursor: 0, changes: [session('d1', 'Gone soon')] }, t);
    const exp = await srv.call('GET', '/account/export', undefined, t);
    assert.equal(exp.body.account.email, 'delete-me@example.com');
    assert.equal(exp.body.records.length, 1);
    assert.equal((await srv.call('DELETE', '/account', { password: 'wrong' }, t)).status, 401);
    assert.equal((await srv.call('DELETE', '/account', { password: 'password123' }, t)).status, 200);
    assert.equal((await srv.call('GET', '/me', undefined, t)).status, 401);
    const user = srv.db.prepare('SELECT * FROM users WHERE email = ?').get('delete-me@example.com');
    assert.equal(user, undefined);
    const orphans = srv.db
      .prepare('SELECT COUNT(*) AS n FROM records WHERE user_id NOT IN (SELECT id FROM users)')
      .get() as { n: number };
    assert.equal(Number(orphans.n), 0);
  });
});

describe('sessions expire after inactivity (NFR-22)', () => {
  test('idle token is rejected', async () => {
    const clock = { now: 1_000_000 };
    const s = await startTestServer({ sessionIdleMs: 60 * 60 * 1000 }, clock);
    try {
      const r = await s.call('POST', '/auth/register', { email: 'idle@example.com', password: 'password123' });
      clock.now += 30 * 60 * 1000;
      assert.equal((await s.call('GET', '/me', undefined, r.body.token)).status, 200);
      clock.now += 2 * 60 * 60 * 1000;
      assert.equal((await s.call('GET', '/me', undefined, r.body.token)).status, 401);
    } finally {
      await s.close();
    }
  });
});

describe('rate limiting', () => {
  test('blocks repeated login attempts', async () => {
    const s = await startTestServer({ authRateLimit: 3 });
    try {
      const codes = [];
      for (let i = 0; i < 5; i++) codes.push((await s.call('POST', '/auth/login', { email: 'a@b.cd', password: 'x' })).status);
      assert.deepEqual(codes, [401, 401, 401, 429, 429]);
    } finally {
      await s.close();
    }
  });
});
