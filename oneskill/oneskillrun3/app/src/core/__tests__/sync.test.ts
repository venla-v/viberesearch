import { buildPush, dirtyKey, emptyCollections, markAllDirty, mergeSyncResponse, toSyncRecord } from '../sync';
import { BUILT_IN_EXERCISES, isDuplicateExerciseName, searchExercises } from '../library';
import { bodyweightToCsv, csvEscape, workoutsToCsv } from '../csv';
import { MUSCLE_GROUPS } from '../types';
import { set, T0, workout } from './fixtures';

function setup() {
  const cols = emptyCollections();
  const w = workout('w1', T0, [{ exerciseId: 'bench', sets: [set(60, 5)] }]);
  cols.workouts[w.id] = w;
  cols.bodyweights.b1 = { id: 'b1', updatedAt: T0, date: '2026-06-01', weightKg: 80 };
  return { cols, w };
}

describe('sync merge (NFR-12, NFR-14)', () => {
  it('pushes dirty records and cleans them when accepted', () => {
    const { cols, w } = setup();
    const dirty = { [dirtyKey('workouts', w.id)]: true as const };
    const pushed = buildPush(cols, dirty);
    expect(pushed).toHaveLength(1);
    const r = mergeSyncResponse(cols, dirty, pushed, {
      accepted: [{ collection: 'workouts', id: w.id, updatedAt: w.updatedAt }],
      conflicts: [],
      changes: [],
      cursor: 7,
    }, T0);
    expect(r.dirty).toEqual({});
    expect(r.cursor).toBe(7);
  });

  it('keeps a record dirty if it changed again during the sync', () => {
    const { cols, w } = setup();
    const dirty = { [dirtyKey('workouts', w.id)]: true as const };
    const pushed = buildPush(cols, dirty);
    cols.workouts[w.id] = { ...w, name: 'renamed', updatedAt: w.updatedAt + 5 };
    const r = mergeSyncResponse(cols, dirty, pushed, {
      accepted: [{ collection: 'workouts', id: w.id, updatedAt: w.updatedAt }],
      conflicts: [],
      changes: [],
      cursor: 1,
    }, T0);
    expect(r.dirty[dirtyKey('workouts', w.id)]).toBe(true);
  });

  it('applies newer remote changes and adds new records', () => {
    const { cols, w } = setup();
    const remote = { ...w, name: 'From phone', updatedAt: w.updatedAt + 10 };
    const newBw = { id: 'b2', updatedAt: T0, date: '2026-06-02', weightKg: 79 };
    const r = mergeSyncResponse(cols, {}, [], {
      accepted: [],
      conflicts: [],
      changes: [toSyncRecord('workouts', remote), toSyncRecord('bodyweights', newBw)],
      cursor: 3,
    }, T0);
    expect(r.collections.workouts.w1.name).toBe('From phone');
    expect(r.collections.bodyweights.b2.weightKg).toBe(79);
  });

  it('does not overwrite a newer unsynced local edit with an older remote one', () => {
    const { cols, w } = setup();
    cols.workouts.w1 = { ...w, name: 'local newer', updatedAt: w.updatedAt + 100 };
    const remote = { ...w, name: 'remote older', updatedAt: w.updatedAt + 50 };
    const dirty = { [dirtyKey('workouts', 'w1')]: true as const };
    const r = mergeSyncResponse(cols, dirty, [], { accepted: [], conflicts: [], changes: [toSyncRecord('workouts', remote)], cursor: 1 }, T0);
    expect(r.collections.workouts.w1.name).toBe('local newer');
    expect(r.dirty[dirtyKey('workouts', 'w1')]).toBe(true);
  });

  it('keeps our losing workout edit as a conflict copy instead of dropping it', () => {
    const { cols, w } = setup();
    const ours = { ...w, name: 'Mine', updatedAt: w.updatedAt + 1 };
    cols.workouts.w1 = ours;
    const dirty = { [dirtyKey('workouts', 'w1')]: true as const };
    const pushed = buildPush(cols, dirty);
    const theirs = { ...w, name: 'Theirs', updatedAt: w.updatedAt + 2 };
    const r = mergeSyncResponse(cols, dirty, pushed, {
      accepted: [],
      conflicts: [toSyncRecord('workouts', theirs)],
      changes: [],
      cursor: 2,
    }, T0 + 99);
    expect(r.conflictCopies).toBe(1);
    const all = Object.values(r.collections.workouts);
    expect(all.map((x) => x.name).sort()).toEqual(['Mine (conflict copy)', 'Theirs']);
    const copy = all.find((x) => x.name.startsWith('Mine'))!;
    expect(r.dirty[dirtyKey('workouts', copy.id)]).toBe(true);
    expect(r.dirty[dirtyKey('workouts', 'w1')]).toBeUndefined();
  });

  it('does not create a copy when the content is identical', () => {
    const { cols, w } = setup();
    const dirty = { [dirtyKey('workouts', 'w1')]: true as const };
    const pushed = buildPush(cols, dirty);
    const r = mergeSyncResponse(cols, dirty, pushed, {
      accepted: [],
      conflicts: [toSyncRecord('workouts', { ...w, updatedAt: w.updatedAt + 1 })],
      changes: [],
      cursor: 2,
    }, T0);
    expect(r.conflictCopies).toBe(0);
  });

  it('applies remote deletions as tombstones', () => {
    const { cols, w } = setup();
    const del = { ...w, deletedAt: T0 + 5, updatedAt: T0 + 5 };
    const r = mergeSyncResponse(cols, {}, [], { accepted: [], conflicts: [], changes: [toSyncRecord('workouts', del)], cursor: 9 }, T0);
    expect(r.collections.workouts.w1.deletedAt).toBe(T0 + 5);
  });

  it('marks everything dirty for the first upload', () => {
    const { cols } = setup();
    expect(Object.keys(markAllDirty(cols)).sort()).toEqual(['bodyweights:b1', 'workouts:w1']);
  });
});

describe('exercise library (FR-1, FR-2)', () => {
  it('has 2–5 exercises for every muscle group with unique ids', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });
  it('searches by name case-insensitively and filters by group', () => {
    expect(searchExercises(BUILT_IN_EXERCISES, 'PRESS').map((e) => e.name)).toContain('Bench Press');
    const legs = searchExercises(BUILT_IN_EXERCISES, '', 'legs');
    expect(legs.every((e) => e.muscleGroup === 'legs')).toBe(true);
    expect(searchExercises(BUILT_IN_EXERCISES, 'press', 'legs').map((e) => e.name)).toEqual(['Leg Press']);
  });
  it('detects duplicate names', () => {
    expect(isDuplicateExerciseName(BUILT_IN_EXERCISES, ' bench press ')).toBe(true);
    expect(isDuplicateExerciseName(BUILT_IN_EXERCISES, 'Zercher squat')).toBe(false);
  });
});

describe('CSV export (FR-34)', () => {
  it('writes one row per set with converted units', () => {
    const w = workout('w1', T0, [{ exerciseId: 'bi-bench-press', sets: [set(100, 5)] }], { note: 'felt "good", strong' });
    const ex = new Map(BUILT_IN_EXERCISES.map((e) => [e.id, e]));
    const csv = workoutsToCsv([w], ex, 'lb').trim().split('\n');
    expect(csv).toHaveLength(2);
    expect(csv[0]).toContain('weight_lb');
    expect(csv[1]).toContain('Bench Press');
    expect(csv[1]).toContain('220.46');
    expect(csv[1]).toContain('"felt ""good"", strong"');
  });
  it('escapes formula-like values', () => {
    expect(csvEscape('=HYPERLINK()')).toBe("'=HYPERLINK()");
    expect(csvEscape(-5)).toBe('-5');
  });
  it('exports bodyweight sorted by date', () => {
    const csv = bodyweightToCsv(
      [
        { id: 'a', updatedAt: 0, date: '2026-02-01', weightKg: 80 },
        { id: 'b', updatedAt: 0, date: '2026-01-01', weightKg: 81 },
      ],
      'kg',
    );
    expect(csv).toBe('date,bodyweight_kg\n2026-01-01,81\n2026-02-01,80\n');
  });
});
