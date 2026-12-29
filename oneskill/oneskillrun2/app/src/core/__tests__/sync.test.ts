import { describe, expect, it } from 'vitest';
import { applyRemote, clearRevs, collectChanges, dirtyKey, markAllDirty, parseDirtyKey } from '../sync';
import { emptyData, type BodyweightEntry, type DataState } from '../types';

function bw(id: string, updatedAt: number, extra: Partial<BodyweightEntry> = {}): BodyweightEntry {
  return { id, date: '2026-01-01', weightKg: 80, createdAt: 1, updatedAt, ...extra };
}

function stateWith(...entries: BodyweightEntry[]): DataState {
  const s = emptyData();
  for (const e of entries) s.bodyweights[e.id] = e;
  return s;
}

describe('sync client', () => {
  it('round-trips dirty keys', () => {
    expect(parseDirtyKey(dirtyKey('sessions', 'a/b'))).toEqual({ collection: 'sessions', id: 'a/b' });
    expect(parseDirtyKey('nope/x')).toBeNull();
  });

  it('collects dirty records with their base revision, without local fields', () => {
    const s = stateWith(bw('1', 10, { rev: 3 }), bw('2', 20));
    const changes = collectChanges(s, { [dirtyKey('bodyweights', '1')]: true, [dirtyKey('bodyweights', 'gone')]: true });
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ collection: 'bodyweights', id: '1', baseRev: 3, updatedAt: 10, deleted: false });
    expect(changes[0].data).not.toHaveProperty('rev');
  });

  it('applies remote records and clears dirty flags for pushed versions', () => {
    const s = stateWith(bw('1', 10));
    const key = dirtyKey('bodyweights', '1');
    const res = applyRemote(s, { [key]: true }, new Map([[key, 10]]), [
      { collection: 'bodyweights', id: '1', rev: 7, updatedAt: 10, deleted: false, data: { ...bw('1', 10) } },
      { collection: 'bodyweights', id: 'new', rev: 8, updatedAt: 5, deleted: false, data: { ...bw('new', 5) } },
    ]);
    expect(res.dirty).toEqual({});
    expect(res.state.bodyweights['1'].rev).toBe(7);
    expect(res.state.bodyweights['new'].weightKg).toBe(80);
    expect(s.bodyweights['new']).toBeUndefined(); // input not mutated
  });

  it('keeps a local edit made while the sync request was in flight (no silent loss)', () => {
    const key = dirtyKey('bodyweights', '1');
    const s = stateWith(bw('1', 15, { weightKg: 81 })); // edited after push snapshot (10)
    const res = applyRemote(s, { [key]: true }, new Map([[key, 10]]), [
      { collection: 'bodyweights', id: '1', rev: 7, updatedAt: 10, deleted: false, data: { ...bw('1', 10) } },
    ]);
    expect(res.state.bodyweights['1'].weightKg).toBe(81);
    expect(res.dirty[key]).toBe(true);
  });

  it('stores remote deletions as tombstones', () => {
    const s = stateWith(bw('1', 10, { rev: 1 }));
    const res = applyRemote(s, {}, new Map(), [
      { collection: 'bodyweights', id: '1', rev: 2, updatedAt: 20, deleted: true, data: { ...bw('1', 20) } },
    ]);
    expect(res.state.bodyweights['1'].deleted).toBe(true);
  });

  it('marks everything dirty and clears revisions', () => {
    const s = stateWith(bw('1', 10, { rev: 1 }));
    expect(markAllDirty(s)).toEqual({ [dirtyKey('bodyweights', '1')]: true });
    expect(clearRevs(s).bodyweights['1'].rev).toBeUndefined();
  });
});
