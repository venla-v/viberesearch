import { newId } from './ids';
import type { BodyweightEntry, Workout, WorkoutExercise } from './types';

/**
 * Ten weeks of plausible training history for demos and manual testing (development builds
 * only). Three sessions a week, slow linear progression, so the prediction has data to use.
 */
export function sampleHistory(now: number): { workouts: Workout[]; bodyweights: BodyweightEntry[] } {
  const DAY = 86_400_000;
  const workouts: Workout[] = [];
  const plan: [string, string[], number[]][] = [
    ['Legs', ['builtin:squat', 'builtin:romanian-deadlift', 'builtin:standing-calf-raise'], [80, 60, 50]],
    ['Push', ['builtin:bench-press', 'builtin:overhead-press', 'builtin:triceps-pushdown'], [60, 35, 25]],
    ['Pull', ['builtin:deadlift', 'builtin:barbell-row', 'builtin:dumbbell-curl'], [100, 50, 12]],
  ];
  const weeks = 10;
  for (let week = 0; week < weeks; week++) {
    plan.forEach(([name, ids, base], day) => {
      const start = now - ((weeks - week) * 7 - day * 2) * DAY + 17 * 3_600_000;
      const exercises: WorkoutExercise[] = ids.map((exerciseId, i) => {
        const weight = base[i] + week * (i === 0 ? 2.5 : 1.25) - (week === 6 ? 2.5 : 0);
        return {
          id: newId(),
          exerciseId,
          sets: [8, 8, 7].map((reps) => ({ id: newId(), reps: i === 0 ? reps - 3 : reps, weightKg: weight, completed: true })),
        };
      });
      const minutes = 50 + ((week * 7 + day * 3) % 25);
      workouts.push({ id: newId(), name, startedAt: start, endedAt: start + minutes * 60_000, exercises, updatedAt: start });
    });
  }
  const bodyweights: BodyweightEntry[] = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(now - (weeks - i) * 7 * DAY);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { id: newId(), date, weightKg: Math.round((82 - i * 0.3 + (i % 3) * 0.2) * 10) / 10, updatedAt: now };
  });
  return { workouts: workouts.filter((w) => w.startedAt < now), bodyweights };
}
