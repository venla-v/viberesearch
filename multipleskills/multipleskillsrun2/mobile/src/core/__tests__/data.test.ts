import { describe, expect, it } from 'vitest';
import { applySyncResult, deleteRecord, emptyData, markAllForUpload, pendingChanges, putRecord, type ServerRecord } from '../data';
import { bodyweightToCsv, csvField, workoutsToCsv } from '../csv';
import { BUILT_IN_EXERCISES, searchExercises } from '../exerciseLibrary';
import { MUSCLE_GROUPS } from '../types';
import { set, workout } from './helpers';

const bw = (id: string, weightKg: number) => ({ id, date: '2026-06-01', weightKg, updatedAt: 1 });

describe('local data and sync bookkeeping', () => {
  it('marks new and changed records dirty', () => {
    const s = putRecord(emptyData(), 'bodyweights', bw('b1', 80));
    expect(pendingChanges(s)).toMatchObject([{ collection: 'bodyweights', id: 'b1', baseRev: 0, deleted: false }]);
  });

  it('drops deletes of records the server never saw', () => {
    const s = deleteRecord(putRecord(emptyData(), 'bodyweights', bw('b1', 80)), 'bodyweights', 'b1');
    expect(pendingChanges(s)).toEqual([]);
  });

  it('applies the server result and clears dirty flags', () => {
    let s = putRecord(emptyData(), 'bodyweights', bw('b1', 80));
    const sent = pendingChanges(s);
    s = applySyncResult(s, sent, { rev: 3, changes: [
      { collection: 'bodyweights', id: 'b1', rev: 3, updatedAt: 1, deleted: false, data: bw('b1', 80) },
      { collection: 'bodyweights', id: 'b2', rev: 2, updatedAt: 1, deleted: false, data: bw('b2', 79) },
    ] });
    expect(pendingChanges(s)).toEqual([]);
    expect(Object.keys(s.bodyweights).sort()).toEqual(['b1', 'b2']);
    expect(s.lastRev).toBe(3);
    s = deleteRecord(s, 'bodyweights', 'b2');
    expect(pendingChanges(s)).toMatchObject([{ id: 'b2', deleted: true, baseRev: 2 }]);
  });

  it('keeps edits made while a sync was in flight', () => {
    let s = putRecord(emptyData(), 'bodyweights', bw('b1', 80));
    const sent = pendingChanges(s);
    s = putRecord(s, 'bodyweights', bw('b1', 81)); // edited during the request
    const server: ServerRecord = { collection: 'bodyweights', id: 'b1', rev: 1, updatedAt: 1, deleted: false, data: bw('b1', 80) };
    s = applySyncResult(s, sent, { rev: 1, changes: [server] });
    expect(s.bodyweights.b1.weightKg).toBe(81);
    expect(pendingChanges(s)).toMatchObject([{ id: 'b1', baseRev: 1 }]);
  });

  it('restores a record when the server rejects a stale delete', () => {
    let s = applySyncResult(emptyData(), [], { rev: 1, changes: [
      { collection: 'bodyweights', id: 'b1', rev: 1, updatedAt: 1, deleted: false, data: bw('b1', 80) },
    ] });
    s = deleteRecord(s, 'bodyweights', 'b1');
    const sent = pendingChanges(s);
    s = applySyncResult(s, sent, { rev: 2, changes: [
      { collection: 'bodyweights', id: 'b1', rev: 2, updatedAt: 5, deleted: false, data: bw('b1', 82) },
    ] });
    expect(s.bodyweights.b1.weightKg).toBe(82);
    expect(pendingChanges(s)).toEqual([]);
  });

  it('re-uploads everything when linking to an account', () => {
    let s = putRecord(emptyData(), 'bodyweights', bw('b1', 80));
    s = applySyncResult(s, pendingChanges(s), { rev: 9, changes: [] });
    s = markAllForUpload(s);
    expect(s.lastRev).toBe(0);
    expect(pendingChanges(s).map((c) => c.id)).toEqual(['b1']);
  });
});

describe('exercise library', () => {
  it('has 2–5 exercises for every muscle group', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
  });
  it('searches by name and filters by muscle group', () => {
    expect(searchExercises(BUILT_IN_EXERCISES, 'press', 'chest').map((e) => e.name)).toEqual(['Bench Press', 'Incline Dumbbell Press']);
    expect(searchExercises(BUILT_IN_EXERCISES, 'CURL leg').map((e) => e.name)).toEqual(['Lying Leg Curl']);
  });
});

describe('CSV export', () => {
  it('quotes fields and blocks formula injection', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(-5)).toBe('-5');
  });
  it('writes one row per set', () => {
    const csv = workoutsToCsv([workout(1, { squat: [set(5, 100), set(5, 100)] })], () => ({
      id: 'squat', name: 'Squat', muscleGroup: 'quads', equipment: 'barbell', builtIn: true, updatedAt: 0,
    }));
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(',Squat,quads,,1,5,100,116.7,yes');
    expect(bodyweightToCsv([bw('b', 80)]).trim().split('\r\n')).toEqual(['date,weight_kg', '2026-06-01,80']);
  });
});
