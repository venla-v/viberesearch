import { describe, expect, it } from 'vitest';
import { applySyncResponse, collectChanges, emptyMeta, key, markAllDirty, tombstone } from '../sync';
import type { DataState } from '../sync';
import { session, set } from './fixtures';

function state(): DataState {
  const s = session(0, { bench: [set(5, 100)] }, 60, { id: 'w1', updatedAt: 1000 });
  return {
    exercises: {},
    templates: {},
    sessions: { w1: s },
    bodyweights: {},
    settings: { unit: 'kg', theme: 'system', restTimerSec: 90, updatedAt: 1 },
  };
}

describe('client sync', () => {
  it('pushes dirty records with their base version', () => {
    const st = state();
    const meta = { ...emptyMeta(), dirty: { [key('session', 'w1')]: true as const }, base: { [key('session', 'w1')]: 500 } };
    const changes = collectChanges(st, meta);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: 'session', id: 'w1', updatedAt: 1000, baseUpdatedAt: 500, deleted: false });
  });

  it('marks everything dirty after sign-in', () => {
    const meta = markAllDirty(state());
    expect(Object.keys(meta.dirty).sort()).toEqual(['session:w1', 'settings:settings']);
    expect(meta.cursor).toBe(0);
  });

  it('clears dirty flags for accepted pushes and applies remote changes', () => {
    const st = state();
    const meta = markAllDirty(st);
    const pushed = collectChanges(st, meta);
    const remote = session(5, {}, 30, { id: 'w2', updatedAt: 2000 });
    const res = applySyncResponse(st, meta, pushed, {
      cursor: 10,
      more: false,
      results: pushed.map((c) => ({ kind: c.kind, id: c.id, accepted: true })),
      changes: [
        { kind: 'session', id: 'w1', updatedAt: 1000, deleted: false, data: st.sessions.w1 },
        { kind: 'session', id: 'w2', updatedAt: 2000, deleted: false, data: remote },
        { kind: 'bodyweight', id: 'b1', updatedAt: 3000, deleted: true, data: null },
      ],
    });
    expect(res.meta.dirty).toEqual({});
    expect(res.meta.cursor).toBe(10);
    expect(res.state.sessions.w2.startedAt).toBe(remote.startedAt);
    expect(res.state.bodyweights.b1.deleted).toBe(true);
    expect(res.meta.base['session:w1']).toBe(1000);
  });

  it('keeps a local edit made during the request', () => {
    const st = state();
    const meta = markAllDirty(st);
    const pushed = collectChanges(st, meta);
    const edited = { ...st, sessions: { w1: { ...st.sessions.w1, name: 'Edited', updatedAt: 5000 } } };
    const res = applySyncResponse(edited, meta, pushed, {
      cursor: 3, more: false,
      results: [{ kind: 'session', id: 'w1', accepted: true }],
      changes: [{ kind: 'session', id: 'w1', updatedAt: 1000, deleted: false, data: st.sessions.w1 }],
    });
    expect(res.state.sessions.w1.name).toBe('Edited');
    expect(res.meta.dirty['session:w1']).toBe(true);
  });

  it('takes the server version when a push is rejected as older', () => {
    const st = state();
    const meta = { ...emptyMeta(), dirty: { 'session:w1': true as const } };
    const pushed = collectChanges(st, meta);
    const res = applySyncResponse(st, meta, pushed, {
      cursor: 4, more: false,
      results: [{ kind: 'session', id: 'w1', accepted: false }],
      changes: [{ kind: 'session', id: 'w1', updatedAt: 9000, deleted: false, data: { ...st.sessions.w1, name: 'Server' } }],
    });
    expect(res.state.sessions.w1.name).toBe('Server');
    expect(res.meta.dirty).toEqual({});
  });

  it('applies remote settings', () => {
    const st = state();
    const res = applySyncResponse(st, emptyMeta(), [], {
      cursor: 1, more: false, results: [],
      changes: [{ kind: 'settings', id: 'settings', updatedAt: 50, deleted: false, data: { unit: 'lb', theme: 'dark', restTimerSec: 60, updatedAt: 50 } }],
    });
    expect(res.state.settings.unit).toBe('lb');
  });

  it('creates tombstones that strip personal data except exercise names', () => {
    const s = state().sessions.w1;
    expect(tombstone('session', s, 10)).toEqual({ id: 'w1', deleted: true, updatedAt: 10 });
    const ex = tombstone('exercise', { id: 'e', name: 'Zercher', muscleGroup: 'legs' as const, builtIn: false, updatedAt: 1 }, 10);
    expect(ex).toMatchObject({ name: 'Zercher', deleted: true });
  });
});
