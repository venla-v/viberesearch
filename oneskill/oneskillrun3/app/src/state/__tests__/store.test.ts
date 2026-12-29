/**
 * Logging and persistence through the app store: an unfinished workout and every logged
 * set survive an app restart (FR-13, NFR-13), finishing moves it to history (FR-12, FR-17).
 */
import { addExercise, addSet, toggleSetCompleted, updateSet } from '../../core/workout';
import { lastPerformance } from '../../core/history';
import type * as StoreModule from '../store';

// One "device storage" shared across simulated app restarts.
jest.mock('@react-native-async-storage/async-storage', () => {
  const g = globalThis as { __deviceStorage?: unknown };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  g.__deviceStorage ??= require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  return g.__deviceStorage;
});

const flush = () => new Promise((r) => setTimeout(r, 0));
let useStore: typeof StoreModule.useStore;

/** Cold start: fresh JS memory (new module instance), same device storage. */
async function restartApp() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('../store') as typeof StoreModule;
  useStore = mod.useStore;
  await mod.hydrate();
}

describe('store persistence', () => {
  beforeAll(async () => {
    await restartApp();
  });

  it('keeps an unfinished workout with its logged sets across a restart', async () => {
    const s = useStore.getState();
    s.startWorkout();
    s.updateActive((w, now) => addExercise(w, 'bi-squat', [], now));
    const key = useStore.getState().active!.exercises[0].key;
    const setId = useStore.getState().active!.exercises[0].sets[0].id;
    s.updateActive((w, now) => updateSet(w, key, setId, { reps: 5, weightKg: 100 }, now));
    s.updateActive((w, now) => toggleSetCompleted(w, key, setId, now));
    s.updateActive((w, now) => addSet(w, key, now));
    await flush();

    await restartApp();
    const a = useStore.getState().active!;
    expect(a).toBeTruthy();
    expect(a.exercises[0].sets[0]).toMatchObject({ reps: 5, weightKg: 100, completed: true });
    expect(a.exercises[0].sets).toHaveLength(2);
  });

  it('finishing saves to history, survives restart, and is used as previous results', async () => {
    const done = useStore.getState().finishActive()!;
    expect(useStore.getState().active).toBeNull();
    expect(done.exercises[0].sets).toHaveLength(1); // the uncompleted set is dropped
    expect(useStore.getState().dirty[`workouts:${done.id}`]).toBe(true);
    await flush();

    await restartApp();
    const workouts = Object.values(useStore.getState().collections.workouts);
    expect(workouts).toHaveLength(1);
    expect(lastPerformance(workouts, 'bi-squat')?.sets[0]).toMatchObject({ reps: 5, weightKg: 100 });
  });

  it('deleting is a synced tombstone and settings persist', async () => {
    const id = Object.keys(useStore.getState().collections.workouts)[0];
    useStore.getState().remove('workouts', id);
    useStore.getState().updateSettings({ unit: 'lb' });
    await flush();
    await restartApp();
    expect(useStore.getState().collections.workouts[id].deletedAt).toBeGreaterThan(0);
    expect(useStore.getState().collections.settings.settings.unit).toBe('lb');
  });

  it('logs one bodyweight entry per date', () => {
    const s = useStore.getState();
    s.addBodyweight('2026-12-01', 80);
    s.addBodyweight('2026-12-01', 79.5);
    s.addBodyweight('2026-12-02', 79);
    const live = Object.values(useStore.getState().collections.bodyweights);
    expect(live).toHaveLength(2);
    expect(live.find((b) => b.date === '2026-12-01')!.weightKg).toBe(79.5);
  });

  it('erasing local data clears everything but keeps default settings', () => {
    useStore.getState().eraseLocalData();
    const st = useStore.getState();
    expect(Object.keys(st.collections.workouts)).toHaveLength(0);
    expect(st.collections.settings.settings.unit).toBe('kg');
  });
});
