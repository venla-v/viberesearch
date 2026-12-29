import type { BodyweightEntry, SetEntry, Workout, WorkoutExercise } from './types';
import { toLocalDateString } from './stats';

/**
 * Demo data for trying statistics and predictions in development builds:
 * 12 weeks of three workouts per week with steady progression, plus weekly
 * bodyweight entries. Deterministic for a given `now`.
 */
export function generateSampleData(now: number, newId: () => string): { workouts: Workout[]; bodyweights: BodyweightEntry[] } {
  const DAY = 86_400_000;
  const weeks = 12;
  const workouts: Workout[] = [];
  const bodyweights: BodyweightEntry[] = [];
  const plans: Array<{ name: string; lifts: Array<[string, number, number, number]> }> = [
    { name: 'Push (sample)', lifts: [['bi-bench-press', 60, 1.25, 5], ['bi-overhead-press', 35, 0.6, 6], ['bi-triceps-pushdown', 20, 0.5, 10]] },
    { name: 'Legs (sample)', lifts: [['bi-squat', 80, 2.5, 5], ['bi-romanian-deadlift', 60, 1.5, 8], ['bi-standing-calf-raise', 40, 1, 12]] },
    { name: 'Pull (sample)', lifts: [['bi-deadlift', 100, 2.5, 5], ['bi-barbell-row', 50, 1, 8], ['bi-db-curl', 10, 0.25, 10]] },
  ];
  const start = now - weeks * 7 * DAY;
  for (let wk = 0; wk < weeks; wk++) {
    plans.forEach((plan, i) => {
      const startedAt = start + (wk * 7 + i * 2) * DAY + 17 * 3600_000;
      if (startedAt > now - 3600_000) return;
      const exercises: WorkoutExercise[] = plan.lifts.map(([exerciseId, base, perWeek, reps]) => {
        // small deterministic wobble so the trend is realistic
        const wobble = ((wk * 7 + i * 3) % 5) - 2;
        const weight = Math.round((base + perWeek * wk + wobble * 0.5) * 4) / 4;
        const sets: SetEntry[] = [0, 1, 2].map((n) => ({
          id: newId(),
          reps: reps - (n === 2 ? 1 : 0),
          weight,
          completed: true,
        }));
        return { key: newId(), exerciseId, sets };
      });
      const durationSec = 45 * 60 + ((wk + i) % 4) * 5 * 60;
      workouts.push({
        id: newId(),
        name: plan.name,
        templateId: null,
        startedAt,
        endedAt: startedAt + durationSec * 1000,
        durationSec,
        exercises,
        updatedAt: now,
      });
    });
    bodyweights.push({
      id: newId(),
      date: toLocalDateString(start + wk * 7 * DAY),
      weight: Math.round((82 - wk * 0.2 + ((wk % 3) - 1) * 0.3) * 10) / 10,
      updatedAt: now,
    });
  }
  return { workouts, bodyweights };
}
