import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.ts';

const session = (id: string, updatedAt: number, name: string, extra: Record<string, unknown> = {}) => ({
  kind: 'session',
  id,
  updatedAt,
  deleted: false,
  data: { id, name, updatedAt, ...extra },
  ...extra,
});

describe('sync', () => {
  let s: Awaited<ReturnType<typeof startTestServer>>;
  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());

  test('push then pull from another device', async () => {
    const token = await s.register('sync1@example.com');
    const push = await s.call('POST', '/sync', { cursor: 0, changes: [session('w1', 1000, 'Push day')] }, token);
    assert.equal(push.status, 200);
    assert.deepEqual(push.body.results, [{ kind: 'session', id: 'w1', accepted: true }]);
    const cursorA = push.body.cursor;

    const deviceB = await s.call('POST', '/sync', { cursor: 0, changes: [] }, token);
    assert.equal(deviceB.body.changes.length, 1);
    assert.equal(deviceB.body.changes[0].data.name, 'Push day');

    const nothingNew = await s.call('POST', '/sync', { cursor: cursorA, changes: [] }, token);
    assert.equal(nothingNew.body.changes.length, 0);
  });

  test('data is encrypted at rest', async () => {
    const token = await s.register('enc@example.com');
    await s.call('POST', '/sync', { cursor: 0, changes: [session('enc1', 1000, 'VerySecretName')] }, token);
    const row = s.db.prepare("SELECT data FROM records WHERE id = 'enc1'").get() as { data: string };
    assert.ok(!row.data.includes('VerySecretName'));
  });

  test('users cannot see each other’s data', async () => {
    const a = await s.register('iso-a@example.com');
    const b = await s.register('iso-b@example.com');
    await s.call('POST', '/sync', { cursor: 0, changes: [session('shared-id', 1000, 'A data')] }, a);
    const pullB = await s.call('POST', '/sync', { cursor: 0, changes: [] }, b);
    assert.equal(pullB.body.changes.length, 0);
    // Same id from another user does not overwrite.
    await s.call('POST', '/sync', { cursor: 0, changes: [session('shared-id', 5000, 'B data')] }, b);
    const pullA = await s.call('POST', '/sync', { cursor: 0, changes: [] }, a);
    assert.equal(pullA.body.changes[0].data.name, 'A data');
  });

  test('conflicts: newest edit wins, loser is archived, nothing silently lost', async () => {
    const token = await s.register('conflict@example.com');
    await s.call('POST', '/sync', { cursor: 0, changes: [session('c1', 1000, 'original')] }, token);
    // Device A edits at t=2000 (based on 1000), device B edits at t=3000 (based on 1000).
    const a = await s.call('POST', '/sync', { cursor: 0, changes: [{ ...session('c1', 2000, 'edit A'), baseUpdatedAt: 1000 }] }, token);
    assert.equal(a.body.conflicts, 0);
    const b = await s.call('POST', '/sync', { cursor: 0, changes: [{ ...session('c1', 3000, 'edit B'), baseUpdatedAt: 1000 }] }, token);
    assert.equal(b.body.conflicts, 1);
    assert.equal(b.body.results[0].accepted, true);
    // A late, older edit loses but is archived.
    const late = await s.call('POST', '/sync', { cursor: 0, changes: [{ ...session('c1', 1500, 'stale edit'), baseUpdatedAt: 1000 }] }, token);
    assert.equal(late.body.results[0].accepted, false);
    const final = late.body.changes.find((c: { id: string }) => c.id === 'c1');
    assert.equal(final.data.name, 'edit B');
    const exp = await s.call('GET', '/account/export', undefined, token);
    const archived = exp.body.conflictArchive.map((c: { data: { name: string } }) => c.data.name).sort();
    assert.deepEqual(archived, ['edit A', 'stale edit']);
  });

  test('re-sending the same version is accepted (idempotent)', async () => {
    const token = await s.register('idem@example.com');
    const ch = session('i1', 1000, 'x');
    await s.call('POST', '/sync', { cursor: 0, changes: [ch] }, token);
    const again = await s.call('POST', '/sync', { cursor: 0, changes: [ch] }, token);
    assert.equal(again.body.results[0].accepted, true);
    assert.equal(again.body.conflicts, 0);
  });

  test('tombstones propagate deletions', async () => {
    const token = await s.register('tomb@example.com');
    await s.call('POST', '/sync', { cursor: 0, changes: [session('t1', 1000, 'x')] }, token);
    await s.call('POST', '/sync', { cursor: 0, changes: [{ kind: 'session', id: 't1', updatedAt: 2000, deleted: true, data: null, baseUpdatedAt: 1000 }] }, token);
    const pull = await s.call('POST', '/sync', { cursor: 0, changes: [] }, token);
    assert.equal(pull.body.changes[0].deleted, true);
  });

  test('pagination with more flag', async () => {
    const token = await s.register('page@example.com');
    const changes = Array.from({ length: 1500 }, (_, i) => session(`p${i}`, 1000, `w${i}`));
    await s.call('POST', '/sync', { cursor: 0, changes }, token);
    const first = await s.call('POST', '/sync', { cursor: 0, changes: [] }, token);
    assert.equal(first.body.changes.length, 1000);
    assert.equal(first.body.more, true);
    const second = await s.call('POST', '/sync', { cursor: first.body.cursor, changes: [] }, token);
    assert.equal(second.body.changes.length, 500);
    assert.equal(second.body.more, false);
  });

  test('rejects invalid changes', async () => {
    const token = await s.register('invalid@example.com');
    const r = await s.call('POST', '/sync', { cursor: 0, changes: [{ kind: 'evil', id: 'x', updatedAt: 1 }] }, token);
    assert.equal(r.status, 400);
  });

  test('account deletion removes all data', async () => {
    const token = await s.register('delete@example.com');
    await s.call('POST', '/sync', { cursor: 0, changes: [session('d1', 1000, 'x')] }, token);
    const del = await s.call('DELETE', '/account', undefined, token);
    assert.equal(del.status, 200);
    assert.equal((await s.call('GET', '/me', undefined, token)).status, 401);
    const userCount = s.db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'delete@example.com'").get() as { n: number };
    assert.equal(userCount.n, 0);
    const recs = s.db.prepare("SELECT COUNT(*) AS n FROM records WHERE id = 'd1'").get() as { n: number };
    assert.equal(recs.n, 0);
    assert.equal((await s.call('POST', '/auth/login', { email: 'delete@example.com', password: 'password123' })).status, 401);
  });
});
