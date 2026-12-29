import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateSampleData } from '../../core/sampleData';
import { exerciseProgress } from '../../core/stats';
import { activePredictionModel } from '../../core/prediction';
import * as W from '../../core/workout';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const flush = () => new Promise((r) => setTimeout(r, 0));

import * as store from '../store';

/** Simulates an app restart: in-memory state is dropped, then reloaded from storage. */
async function freshStore() {
  store.useStore.setState({
    hydrated: false,
    active: null,
    workouts: [],
    templates: [],
    bodyweights: [],
    customExercises: [],
    settings: store.defaultSettings(),
  });
  await store.hydrate();
  return store;
}

beforeEach(async () => {
  await store.resetLocalData();
  await AsyncStorage.clear();
});

describe('store persistence (FR-13, NFR-13, FR-31)', () => {
  it('keeps an unfinished workout across an app restart and resumes it', async () => {
    let m = await freshStore();
    await m.hydrate();
    m.actions.startWorkout();
    m.actions.updateActive((w, c) => W.addExercise(w, c, 'bi-squat', []));
    const key = m.useStore.getState().active!.exercises[0].key;
    const setId = m.useStore.getState().active!.exercises[0].sets[0].id;
    m.actions.updateActive((w, c) => W.updateSet(w, c, key, setId, { reps: 5, weight: 100, completed: true }));
    await flush();

    // "restart": new module instance reading from storage
    m = await freshStore();
    await m.hydrate();
    const active = m.useStore.getState().active;
    expect(active).not.toBeNull();
    expect(active!.exercises[0].sets[0]).toMatchObject({ reps: 5, weight: 100, completed: true });

    const done = m.actions.finishActive();
    expect(done?.durationSec).toBeGreaterThanOrEqual(0);
    await flush();
    m = await freshStore();
    await m.hydrate();
    expect(m.useStore.getState().active).toBeNull();
    expect(m.useStore.getState().workouts).toHaveLength(1);
  });

  it('starts from a template with previous values and keeps past workouts when the template is deleted (TR-10)', async () => {
    const m = await freshStore();
    await m.hydrate();
    const t = m.actions.createTemplate('Legs');
    m.actions.updateTemplate(t.id, (x, c) => W.templateAddExercise(x, c, 'bi-squat'));
    m.actions.startWorkout(t.id);
    const a = m.useStore.getState().active!;
    m.actions.updateActive((w, c) => W.updateSet(w, c, a.exercises[0].key, a.exercises[0].sets[0].id, { reps: 5, weight: 90 }));
    m.actions.finishActive();
    m.actions.startWorkout(t.id);
    expect(m.useStore.getState().active!.exercises[0].sets[0]).toMatchObject({ reps: 5, weight: 90, completed: false });
    m.actions.discardActive();
    m.actions.deleteTemplate(t.id);
    expect(m.useStore.getState().templates).toHaveLength(0); // never synced → removed outright
    expect(m.useStore.getState().workouts).toHaveLength(1);
  });

  it('tombstones synced records so deletions sync, and validates bodyweight', async () => {
    const m = await freshStore();
    await m.hydrate();
    m.actions.addBodyweight('2026-01-01', 80);
    m.actions.addBodyweight('2026-01-01', 81); // same day updates
    const bw = m.useStore.getState().bodyweights;
    expect(bw).toHaveLength(1);
    expect(bw[0].weight).toBe(81);
    m.useStore.setState({ bodyweights: [{ ...bw[0], syncedAt: bw[0].updatedAt }] });
    m.actions.deleteBodyweight(bw[0].id);
    expect(m.useStore.getState().bodyweights[0].deletedAt).toBeTruthy();
    expect(() => m.actions.addBodyweight('2026-01-02', -1)).toThrow();
    expect(() => m.actions.addBodyweight('bad', 80)).toThrow();
  });

  it('adds custom exercises and rejects duplicates (FR-2)', async () => {
    const m = await freshStore();
    await m.hydrate();
    const e = m.actions.addCustomExercise('Landmine press', 'shoulders');
    expect(m.allExercises(m.useStore.getState()).some((x) => x.id === e.id)).toBe(true);
    expect(() => m.actions.addCustomExercise('landmine  PRESS', 'chest')).toThrow();
  });

  it('resets local data', async () => {
    const m = await freshStore();
    await m.hydrate();
    m.actions.setUnit('lb');
    await m.resetLocalData();
    expect(m.useStore.getState().settings.unit).toBe('kg');
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});

describe('sample data', () => {
  it('is rich enough for a prediction', () => {
    let i = 0;
    const now = new Date(2026, 5, 1).getTime();
    const { workouts, bodyweights } = generateSampleData(now, () => `s${i++}`);
    expect(workouts.length).toBeGreaterThan(30);
    expect(bodyweights).toHaveLength(12);
    const pts = exerciseProgress(workouts, 'bi-bench-press', 'all', now).map((p) => ({ t: p.t, value: p.topSet }));
    const r = activePredictionModel.predict(pts, { now });
    expect(r.ok && r.prediction.slopePerWeek).toBeGreaterThan(0);
  });
});
