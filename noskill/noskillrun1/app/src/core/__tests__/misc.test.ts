import { bodyweightToCsv, csvField, workoutsToCsv } from '../csv';
import { BUILT_IN_EXERCISES, DuplicateExerciseError, searchExercises, validateCustomExerciseName } from '../exercises';
import { applyServerChanges, collectChanges, markAllUnsynced, pruneSyncedTombstones, type SyncData } from '../sync';
import { MUSCLE_GROUPS } from '../types';
import { set, T0, workout } from './helpers';

describe('exercise library (FR-1, FR-2)', () => {
  it('has 2–5 built-in exercises per muscle group with unique ids', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });

  it('searches by name (case/word-order insensitive) and filters by muscle group', () => {
    expect(searchExercises(BUILT_IN_EXERCISES, 'bench').map((e) => e.name)).toEqual([
      'Bench Press',
      'Dumbbell Bench Press',
      'Incline Bench Press',
    ]);
    expect(searchExercises(BUILT_IN_EXERCISES, 'PRESS bench', 'chest')).toHaveLength(3);
    expect(searchExercises(BUILT_IN_EXERCISES, '', 'calves')).toHaveLength(2);
    expect(searchExercises(BUILT_IN_EXERCISES, 'press', 'shoulders').map((e) => e.id)).toEqual([
      'bi-db-shoulder-press',
      'bi-overhead-press',
    ]);
  });

  it('validates custom exercise names', () => {
    expect(validateCustomExerciseName(BUILT_IN_EXERCISES, '  Cable   fly ')).toBe('Cable fly');
    expect(() => validateCustomExerciseName(BUILT_IN_EXERCISES, 'bench press')).toThrow(DuplicateExerciseError);
    expect(() => validateCustomExerciseName(BUILT_IN_EXERCISES, '')).toThrow();
  });
});

describe('CSV export (FR-34)', () => {
  it('escapes fields', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=HYPERLINK()')).toBe("'=HYPERLINK()");
    expect(csvField(-2.5)).toBe('-2.5');
    expect(csvField(null)).toBe('');
  });
  it('exports one row per set in the chosen unit', () => {
    const w = workout(T0, [['bi-bench-press', [set(5, 100), set(3, 110, false)]]], { name: 'Push, heavy' });
    const csv = workoutsToCsv([w], BUILT_IN_EXERCISES, 'lb').trim().split('\r\n');
    expect(csv).toHaveLength(3);
    expect(csv[0]).toContain('weight_lb');
    expect(csv[1]).toContain('"Push, heavy"');
    expect(csv[1]).toContain('Bench Press,chest,,1,5,220.46,yes,257.2');
    expect(csv[2]).toContain(',2,3,242.51,no,');
  });
  it('exports bodyweight sorted by date', () => {
    const csv = bodyweightToCsv(
      [
        { id: 'b', date: '2026-02-01', weight: 80, updatedAt: 1 },
        { id: 'a', date: '2026-01-01', weight: 81.5, updatedAt: 1 },
      ],
      'kg',
    );
    expect(csv).toBe('date,weight_kg\r\n2026-01-01,81.5\r\n2026-02-01,80\r\n');
  });
});

describe('client sync (NFR-12, NFR-14)', () => {
  const base = (): SyncData => ({
    exercises: [
      { ...BUILT_IN_EXERCISES[0] },
      { id: 'cx', name: 'Custom', muscleGroup: 'core', builtIn: false, updatedAt: 5 },
    ],
    templates: [{ id: 't1', name: 'T', exercises: [], updatedAt: 10, syncedAt: 10 }],
    workouts: [
      workout(T0, [['bi-squat', [set(5, 100)]]]),
      workout(T0 + 1, [], { endedAt: null }), // in-progress: never pushed
    ],
    bodyweights: [],
    settings: { id: 'settings', unit: 'kg', restTimerSec: 90, updatedAt: 1 },
  });

  it('collects only dirty, syncable records', () => {
    const d = base();
    const c = collectChanges(d);
    expect(c.map((r) => `${r.kind}:${r.id}`).sort()).toEqual(
      ['exercise:cx', `workout:${d.workouts[0].id}`, 'settings:settings'].sort(),
    );
    expect(c.find((r) => r.kind === 'exercise')!.data).not.toHaveProperty('syncedAt');
    expect(c.find((r) => r.kind === 'exercise')!.baseUpdatedAt).toBeNull();
  });

  it('applies server records and marks them synced', () => {
    const d = base();
    const pushed = new Map(collectChanges(d).map((r) => [`${r.kind}:${r.id}`, r.updatedAt]));
    const out = applyServerChanges(
      d,
      [
        { kind: 'exercise', id: 'cx', updatedAt: 5, deletedAt: null, data: { name: 'Custom', muscleGroup: 'core', builtIn: false } },
        { kind: 'template', id: 't2', updatedAt: 20, deletedAt: null, data: { name: 'Remote', exercises: [] } },
        { kind: 'settings', id: 'settings', updatedAt: 30, deletedAt: null, data: { unit: 'lb', restTimerSec: 60 } },
      ],
      pushed,
    );
    expect(out.exercises.find((e) => e.id === 'cx')!.syncedAt).toBe(5);
    expect(out.templates.map((t) => t.name).sort()).toEqual(['Remote', 'T']);
    expect(out.settings.unit).toBe('lb');
    expect(collectChanges(out).map((r) => r.kind)).toEqual(['workout']); // workout not echoed in this test
  });

  it('keeps a local edit made while the sync was in flight', () => {
    const d = base();
    const pushed = new Map([['template:t1', 10]]);
    d.templates[0] = { ...d.templates[0], name: 'Edited locally', updatedAt: 15 };
    const out = applyServerChanges(
      d,
      [{ kind: 'template', id: 't1', updatedAt: 12, deletedAt: null, data: { name: 'Server', exercises: [] } }],
      pushed,
    );
    expect(out.templates[0].name).toBe('Edited locally');
    expect(collectChanges(out).find((r) => r.id === 't1')!.baseUpdatedAt).toBe(10);
  });

  it('marks all unsynced and prunes confirmed tombstones', () => {
    const d = base();
    d.templates.push({ id: 'gone', name: 'x', exercises: [], updatedAt: 3, syncedAt: 3, deletedAt: 3 });
    expect(pruneSyncedTombstones(d).templates.map((t) => t.id)).toEqual(['t1']);
    expect(markAllUnsynced(d).templates.every((t) => t.syncedAt === undefined)).toBe(true);
  });
});
