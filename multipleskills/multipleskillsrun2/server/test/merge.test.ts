import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideMerge, type IncomingRecord, type StoredRecord } from '../src/merge.ts';

const stored = (o: Partial<StoredRecord> = {}): StoredRecord => ({ rev: 5, updatedAt: 1000, deleted: false, data: { name: 'A' }, ...o });
const incoming = (o: Partial<IncomingRecord> = {}): IncomingRecord => ({
  collection: 'workouts', id: 'w1', baseRev: 5, updatedAt: 2000, deleted: false, data: { name: 'B' }, ...o,
});

test('new record is written', () => assert.deepEqual(decideMerge(undefined, incoming()), { action: 'write' }));
test('no conflict when client saw latest rev', () => assert.equal(decideMerge(stored(), incoming()).action, 'write'));
test('conflicting workout edits keep both versions', () => {
  const d = decideMerge(stored({ rev: 7 }), incoming());
  assert.equal(d.action, 'copy');
  assert.equal(d.action === 'copy' && d.data.name, 'B (conflict copy)');
});
test('conflicting template edits keep both versions', () =>
  assert.equal(decideMerge(stored({ rev: 7 }), incoming({ collection: 'templates' })).action, 'copy'));
test('identical conflicting data is skipped', () =>
  assert.equal(decideMerge(stored({ rev: 7 }), incoming({ data: { name: 'A' } })).action, 'skip'));
test('edit beats delete: client delete of server-edited record is skipped', () =>
  assert.equal(decideMerge(stored({ rev: 7 }), incoming({ deleted: true, data: null })).action, 'skip'));
test('edit beats delete: client edit of server-deleted record is written', () =>
  assert.equal(decideMerge(stored({ rev: 7, deleted: true, data: null }), incoming()).action, 'write'));
test('small records use last writer wins', () => {
  assert.equal(decideMerge(stored({ rev: 7, updatedAt: 1000 }), incoming({ collection: 'bodyweights', updatedAt: 2000 })).action, 'write');
  assert.equal(decideMerge(stored({ rev: 7, updatedAt: 3000 }), incoming({ collection: 'settings', updatedAt: 2000 })).action, 'skip');
});
