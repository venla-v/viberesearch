import { describe, expect, it } from 'vitest';
import { bodyweightToCsv, csvField, workoutsToCsv } from '../csv';
import { incomingWins, localChanges, mergeRemote } from '../sync';
import { BUILT_IN_EXERCISES } from '../exerciseLibrary';
import { at, session, set } from './fixtures';

describe('CSV export (FR-34)', () => {
  it('escapes fields and blocks formula injection', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(-5)).toBe('-5');
    expect(csvField(null)).toBe('');
  });

  it('writes one row per set in the chosen unit', () => {
    const s = session(at(2026, 3, 2), [['bi-bench-press', [set(5, 100), set(5, 100, false)]]], { note: 'good, strong' });
    const csv = workoutsToCsv([s], BUILT_IN_EXERCISES, 'lb');
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('weight_lb');
    expect(lines[1]).toContain('Bench Press');
    expect(lines[1]).toContain('220.46');
    expect(lines[1]).toContain('"good, strong"');
    expect(lines[2]).toContain(',no,');
  });

  it('exports bodyweight sorted by date', () => {
    const csv = bodyweightToCsv(
      [
        { id: 'b', date: '2026-02-01', weightKg: 80, updatedAt: 1 },
        { id: 'a', date: '2026-01-01', weightKg: 81, updatedAt: 1 },
      ],
      'kg',
    );
    expect(csv).toBe('date,weight_kg\r\n2026-01-01,81\r\n2026-02-01,80\r\n');
  });
});

describe('sync merge (NFR-14)', () => {
  const rec = (id: string, updatedAt: number, extra: object = {}) => ({ id, updatedAt, ...extra });

  it('uses last-writer-wins with ties keeping the current copy', () => {
    expect(incomingWins(undefined, rec('a', 1))).toBe(true);
    expect(incomingWins(rec('a', 2), rec('a', 3))).toBe(true);
    expect(incomingWins(rec('a', 3), rec('a', 3))).toBe(false);
    expect(incomingWins(rec('a', 4), rec('a', 3))).toBe(false);
  });

  it('merges remote records into local ones', () => {
    const local = [rec('a', 5, { v: 'local-new' }), rec('b', 1, { v: 'local-old' })];
    const remote = [rec('a', 3, { v: 'remote-old' }), rec('b', 2, { v: 'remote-new' }), rec('c', 1, { deleted: true })];
    const merged = mergeRemote(local, remote);
    expect(merged.find((r) => r.id === 'a')).toMatchObject({ v: 'local-new' });
    expect(merged.find((r) => r.id === 'b')).toMatchObject({ v: 'remote-new' });
    expect(merged.find((r) => r.id === 'c')).toMatchObject({ deleted: true });
    expect(mergeRemote(local, [])).toBe(local);
  });

  it('selects local changes after the last push, including tombstones', () => {
    const ch = localChanges('templates', [rec('a', 5), rec('b', 10, { deleted: true })], 5);
    expect(ch).toEqual([{ collection: 'templates', id: 'b', updatedAt: 10, deleted: true, data: rec('b', 10, { deleted: true }) }]);
  });
});
