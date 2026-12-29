import { describe, expect, it } from 'vitest';
import {
  applySyncResponse,
  collectPendingChanges,
  commitActiveWorkout,
  deleteBodyweight,
  deleteTemplate,
  deleteWorkout,
  markAllPending,
  putBodyweight,
  putSettings,
  putTemplate,
  putWorkout,
  recordKey,
  setActiveWorkout,
  signedOutData,
  type RecordChange,
} from '../data';
import { createTemplate } from '../templates';
import { emptyData } from '../types';
import { finishWorkout, startWorkoutFromTemplate } from '../workout';
import { set, T0, workout } from './helpers';

describe('local data changes', () => {
  it('marks saved records pending for sync', () => {
    const d = putTemplate(emptyData(), { ...createTemplate('Push', T0), id: 't1' });
    expect(d.sync.pending[recordKey('template', 't1')]).toBe(true);
    expect(collectPendingChanges(d)).toEqual([
      expect.objectContaining({ type: 'template', id: 't1', deleted: false, updatedAt: T0 }),
    ]);
  });

  it('deleting a template keeps workouts based on it (TR-10)', () => {
    let d = putTemplate(emptyData(), { ...createTemplate('Push', T0), id: 't1' });
    const w = finishWorkout(startWorkoutFromTemplate(d.templates.t1!, {}, T0), T0 + 1000);
    d = putWorkout(d, w);
    d = deleteTemplate(d, 't1', T0 + 2000);
    expect(d.templates.t1).toBeUndefined();
    expect(d.workouts[w.id]?.templateId).toBe('t1');
    expect(collectPendingChanges(d)).toContainEqual(
      expect.objectContaining({ type: 'template', id: 't1', deleted: true, updatedAt: T0 + 2000 }),
    );
  });

  it('re-saving a deleted record clears its tombstone', () => {
    const w = workout(T0, [{ exerciseId: 'bi-squat', sets: [set(5, 100)] }], { id: 'w1' });
    let d = putWorkout(emptyData(), w);
    d = deleteWorkout(d, 'w1', T0 + 1);
    expect(d.sync.tombstones['workout:w1']).toBe(T0 + 1);
    d = putWorkout(d, { ...w, updatedAt: T0 + 2 });
    expect(d.sync.tombstones['workout:w1']).toBeUndefined();
  });

  it('keeps one bodyweight entry per date', () => {
    let d = putBodyweight(emptyData(), { id: 'a', date: '2026-01-01', weight: 80, updatedAt: 1 });
    d = putBodyweight(d, { id: 'b', date: '2026-01-01', weight: 79, updatedAt: 2 });
    expect(Object.values(d.bodyweight)).toEqual([{ id: 'b', date: '2026-01-01', weight: 79, updatedAt: 2 }]);
    expect(d.sync.tombstones['bodyweight:a']).toBe(2);
    d = deleteBodyweight(d, 'b', 3);
    expect(d.bodyweight).toEqual({});
  });

  it('committing the active workout moves it into history', () => {
    const w = workout(T0, [{ exerciseId: 'bi-squat', sets: [set(5, 100)] }], { id: 'w1' });
    let d = setActiveWorkout(emptyData(), { ...w, endedAt: null });
    d = commitActiveWorkout(d, w);
    expect(d.active).toBeNull();
    expect(d.workouts.w1).toBe(w);
  });

  it('markAllPending queues all local data (first sign-in)', () => {
    let d = putTemplate(emptyData(), { ...createTemplate('A', T0), id: 't1' });
    d = { ...d, sync: { ...d.sync, pending: {} } };
    d = putSettings(d, { ...d.settings, unit: 'lb', updatedAt: 5 });
    d = { ...d, sync: { ...d.sync, pending: {} } };
    d = markAllPending(d);
    expect(Object.keys(d.sync.pending).sort()).toEqual(['settings:settings', 'template:t1']);
  });

  it('signedOutData removes personal data but keeps preferences', () => {
    let d = putTemplate(emptyData(), { ...createTemplate('A', T0), id: 't1' });
    d = { ...d, settings: { ...d.settings, unit: 'lb' }, account: { userId: 'u', email: 'e', token: 't' } };
    const out = signedOutData(d);
    expect(out.templates).toEqual({});
    expect(out.account).toBeNull();
    expect(out.settings.unit).toBe('lb');
  });
});

describe('sync merge (NFR-12, NFR-14)', () => {
  const base = () => putTemplate(emptyData(), { ...createTemplate('Mine', T0), id: 't1' });

  it('clears pending flags for accepted changes and advances the cursor', () => {
    const d = base();
    const sent = collectPendingChanges(d);
    const out = applySyncResponse(d, sent, [{ ...sent[0]!, seq: 7 }], 7, T0 + 10);
    expect(out.sync.pending).toEqual({});
    expect(out.sync.cursor).toBe(7);
    expect(out.sync.lastSyncAt).toBe(T0 + 10);
  });

  it('keeps an edit made while the request was in flight pending', () => {
    const d = base();
    const sent = collectPendingChanges(d);
    const edited = putTemplate(d, { ...d.templates.t1!, name: 'Edited', updatedAt: T0 + 5 });
    const out = applySyncResponse(edited, sent, [], 3, T0 + 10);
    expect(out.sync.pending['template:t1']).toBe(true);
    expect(out.templates.t1!.name).toBe('Edited');
  });

  it('applies remote records and deletions', () => {
    let d = putWorkout(emptyData(), workout(T0, [], { id: 'w1' }));
    d = { ...d, sync: { ...d.sync, pending: {} } };
    const remote: RecordChange[] = [
      { type: 'workout', id: 'w1', updatedAt: T0 + 1, deleted: true, data: null, seq: 1 },
      {
        type: 'template',
        id: 't9',
        updatedAt: T0,
        deleted: false,
        data: { ...createTemplate('Remote', T0), id: 't9' },
        seq: 2,
      },
      {
        type: 'settings',
        id: 'settings',
        updatedAt: T0,
        deleted: false,
        data: { ...d.settings, unit: 'lb', updatedAt: T0 },
        seq: 3,
      },
    ];
    const out = applySyncResponse(d, [], remote, 3, T0);
    expect(out.workouts.w1).toBeUndefined();
    expect(out.templates.t9!.name).toBe('Remote');
    expect(out.settings.unit).toBe('lb');
  });

  it('a newer local pending edit wins over an older remote one', () => {
    const d = putTemplate(emptyData(), { ...createTemplate('Local newer', T0 + 100), id: 't1' });
    const remote: RecordChange = {
      type: 'template',
      id: 't1',
      updatedAt: T0,
      deleted: false,
      data: { ...createTemplate('Remote older', T0), id: 't1' },
      seq: 4,
    };
    const out = applySyncResponse(d, [], [remote], 4, T0);
    expect(out.templates.t1!.name).toBe('Local newer');
    expect(out.sync.pending['template:t1']).toBe(true);
  });

  it('a newer remote edit replaces an older local pending one', () => {
    const d = putTemplate(emptyData(), { ...createTemplate('Local older', T0), id: 't1' });
    const remote: RecordChange = {
      type: 'template',
      id: 't1',
      updatedAt: T0 + 100,
      deleted: false,
      data: { ...createTemplate('Remote newer', T0 + 100), id: 't1' },
      seq: 4,
    };
    const out = applySyncResponse(d, [], [remote], 4, T0);
    expect(out.templates.t1!.name).toBe('Remote newer');
    expect(out.sync.pending['template:t1']).toBeUndefined();
  });

  it('does not touch the active (in-progress) workout', () => {
    const active = { ...workout(T0, [], { id: 'a1' }), endedAt: null };
    const d = setActiveWorkout(emptyData(), active);
    const out = applySyncResponse(d, [], [], 0, T0);
    expect(out.active).toBe(active);
  });
});
