import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveChange, validateChanges, type Change, type StoredRecord } from '../src/sync.ts';
import { decrypt, encrypt, hashPassword, verifyPassword } from '../src/security.ts';
import { randomBytes } from 'node:crypto';

const existing = (o: Partial<StoredRecord> = {}): StoredRecord => ({
  collection: 'sessions',
  id: 'a',
  rev: 5,
  updatedAt: 100,
  deleted: false,
  data: { id: 'a', name: 'Server' },
  ...o,
});
const change = (o: Partial<Change> = {}): Change => ({
  collection: 'sessions',
  id: 'a',
  baseRev: 5,
  updatedAt: 200,
  deleted: false,
  data: { id: 'a', name: 'Client' },
  ...o,
});

test('accepts new records and edits based on the latest revision', () => {
  assert.equal(resolveChange(null, change()).action, 'accept');
  assert.equal(resolveChange(existing(), change()).action, 'accept');
});

test('concurrent workout/template edits keep both versions (fork)', () => {
  assert.equal(resolveChange(existing(), change({ baseRev: 4 })).action, 'fork');
  assert.equal(resolveChange(existing({ collection: 'templates' }), change({ collection: 'templates', baseRev: 4 })).action, 'fork');
});

test('concurrent edits of other records: last write wins', () => {
  const ex = existing({ collection: 'bodyweights' });
  assert.equal(resolveChange(ex, change({ collection: 'bodyweights', baseRev: 4, updatedAt: 200 })).action, 'accept');
  assert.equal(resolveChange(ex, change({ collection: 'bodyweights', baseRev: 4, updatedAt: 50 })).action, 'reject');
  assert.equal(resolveChange(ex, change({ collection: 'settings', baseRev: undefined, updatedAt: 50 })).action, 'reject');
});

test('an edit always beats a concurrent delete', () => {
  assert.equal(resolveChange(existing(), change({ baseRev: 4, deleted: true })).action, 'reject');
  assert.equal(resolveChange(existing({ deleted: true }), change({ baseRev: 4 })).action, 'accept');
});

test('identical concurrent data is a no-op', () => {
  assert.equal(resolveChange(existing(), change({ baseRev: 4, data: { id: 'a', name: 'Server' } })).action, 'reject');
});

test('validates untrusted changes', () => {
  assert.ok('error' in validateChanges('x'));
  assert.ok('error' in validateChanges([{ collection: 'users', id: 'a', updatedAt: 1, data: {} }]));
  assert.ok('error' in validateChanges([{ collection: 'sessions', id: '', updatedAt: 1, data: {} }]));
  const ok = validateChanges([{ collection: 'sessions', id: 'a', updatedAt: 1, data: { id: 'evil', x: 1 } }]);
  assert.ok('changes' in ok);
  assert.equal(ok.changes[0].data.id, 'a'); // id inside data cannot differ from the record id
});

test('passwords are hashed and verified; data encryption round-trips', async () => {
  const h = await hashPassword('correct horse');
  assert.ok(!h.includes('correct horse'));
  assert.equal(await verifyPassword('correct horse', h), true);
  assert.equal(await verifyPassword('wrong', h), false);
  const key = randomBytes(32);
  const enc = encrypt('{"secret":1}', key);
  assert.ok(!enc.includes('secret'));
  assert.equal(decrypt(enc, key), '{"secret":1}');
  assert.throws(() => decrypt(enc, randomBytes(32)));
});
