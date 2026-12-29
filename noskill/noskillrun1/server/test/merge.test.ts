import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { conflictCopyId, resolve, validateIncoming, type Incoming, type Rec } from '../src/merge.ts';

const rec = (over: Partial<Rec> = {}): Rec => ({
  kind: 'workout',
  id: 'w1',
  updatedAt: 100,
  deletedAt: null,
  data: { id: 'w1', name: 'Push', exercises: [] },
  ...over,
});
const inc = (over: Partial<Incoming> = {}): Incoming => ({ ...rec(), baseUpdatedAt: null, ...over });

describe('sync conflict resolution (NFR-14)', () => {
  it('stores new records', () => {
    const r = resolve(null, inc());
    assert.equal(r.store?.id, 'w1');
    assert.equal(r.conflict, false);
  });

  it('accepts an edit based on the current server version', () => {
    const r = resolve(rec(), inc({ updatedAt: 200, baseUpdatedAt: 100, data: { name: 'Push v2' } }));
    assert.equal(r.store?.data.name, 'Push v2');
    assert.equal(r.conflict, false);
    assert.deepEqual(r.extra, []);
  });

  it('treats a re-sent identical version as a no-op', () => {
    const r = resolve(rec(), inc({ baseUpdatedAt: null }));
    assert.equal(r.store, null);
    assert.equal(r.conflict, false);
  });

  it('later edit wins a workout conflict and the loser is kept as a copy', () => {
    const server = rec({ updatedAt: 300, data: { id: 'w1', name: 'Push', note: 'phone' } });
    const r = resolve(server, inc({ updatedAt: 250, baseUpdatedAt: 100, data: { id: 'w1', name: 'Push', note: 'tablet' } }));
    assert.equal(r.conflict, true);
    assert.equal(r.store, null); // server version (300) wins
    assert.equal(r.extra.length, 1);
    assert.equal(r.extra[0].id, conflictCopyId('w1', 250));
    assert.equal(r.extra[0].data.note, 'tablet');
    assert.equal(r.extra[0].data.name, 'Push (conflict copy)');

    const r2 = resolve(server, inc({ updatedAt: 400, baseUpdatedAt: 100, data: { id: 'w1', name: 'Push', note: 'tablet' } }));
    assert.equal(r2.store?.data.note, 'tablet');
    assert.equal(r2.extra[0].data.note, 'phone');
  });

  it('is deterministic on equal timestamps', () => {
    const a = rec({ updatedAt: 300, data: { name: 'A' } });
    const b = inc({ updatedAt: 300, baseUpdatedAt: 100, data: { name: 'B' } });
    const r = resolve(a, b);
    // B > A lexicographically → incoming wins
    assert.equal(r.store?.data.name, 'B');
  });

  it('uses last-write-wins without copies for other kinds and deletions', () => {
    const t = resolve(
      rec({ kind: 'template', updatedAt: 300, data: { name: 'A' } }),
      inc({ kind: 'template', updatedAt: 200, baseUpdatedAt: 100, data: { name: 'B' } }),
    );
    assert.equal(t.store, null);
    assert.deepEqual(t.extra, []);
    const d = resolve(rec({ updatedAt: 300 }), inc({ updatedAt: 350, deletedAt: 350, baseUpdatedAt: 100 }));
    assert.equal(d.store?.deletedAt, 350);
    assert.deepEqual(d.extra, []);
  });

  it('identical content on both sides is not a conflict', () => {
    const r = resolve(rec({ updatedAt: 300 }), inc({ updatedAt: 310, baseUpdatedAt: 100 }));
    assert.equal(r.conflict, false);
    assert.equal(r.store?.updatedAt, 310);
  });

  it('validates incoming records', () => {
    assert.equal(validateIncoming(inc()), null);
    assert.match(String(validateIncoming({ ...inc(), kind: 'user' })), /kind/);
    assert.match(String(validateIncoming({ ...inc(), id: '' })), /id/);
    assert.match(String(validateIncoming({ ...inc(), data: [] })), /data/);
    assert.match(String(validateIncoming(null)), /object/);
  });
});
