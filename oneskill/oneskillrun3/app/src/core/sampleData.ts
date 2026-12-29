/**
 * Demo data for development and reviews: ~12 weeks of a 3-day split with gradual
 * progression, plus bodyweight entries. Only offered in development builds.
 */
import { newId } from './ids';
import type { BodyweightEntry, WorkoutSession, WorkoutTemplate } from './types';

const DAY = 86400000;

export function generateSampleData(now: number, weeks = 12): {
  workouts: WorkoutSession[];
  templates: WorkoutTemplate[];
  bodyweights: BodyweightEntry[];
} {
  const plans: { name: string; lifts: [string, number, number, number][] }[] = [
    { name: 'Push', lifts: [['bi-bench-press', 70, 1.25, 5], ['bi-overhead-press', 40, 0.6, 6], ['bi-triceps-pushdown', 25, 0.4, 10]] },
    { name: 'Pull', lifts: [['bi-deadlift', 110, 2.5, 5], ['bi-barbell-row', 60, 1, 8], ['bi-db-curl', 12, 0.25, 10]] },
    { name: 'Legs', lifts: [['bi-squat', 90, 2, 5], ['bi-leg-press', 140, 3, 10], ['bi-leg-curl', 35, 0.5, 12]] },
  ];
  const templates: WorkoutTemplate[] = plans.map((p) => ({
    id: newId(),
    updatedAt: now,
    name: p.name,
    exercises: p.lifts.map(([exerciseId]) => ({ key: newId(), exerciseId, plannedSets: 3 })),
  }));
  const workouts: WorkoutSession[] = [];
  const start = now - weeks * 7 * DAY;
  let session = 0;
  for (let d = 0; d < weeks * 7; d++) {
    if (![0, 2, 4].includes(d % 7)) continue;
    const plan = plans[session % 3];
    const week = Math.floor(d / 7);
    const startedAt = start + d * DAY + 17 * 3600000;
    const duration = (50 + ((session * 7) % 25)) * 60000;
    workouts.push({
      id: newId(),
      updatedAt: startedAt + duration,
      name: plan.name,
      templateId: templates[session % 3].id,
      startedAt,
      endedAt: startedAt + duration,
      exercises: plan.lifts.map(([exerciseId, base, inc, reps]) => {
        const w = Math.round((base + inc * week) / 2.5) * 2.5;
        return {
          key: newId(),
          exerciseId,
          sets: [0, 1, 2].map((i) => ({ id: newId(), weightKg: w, reps: reps - (i === 2 && week % 3 === 0 ? 1 : 0), completed: true })),
        };
      }),
    });
    session++;
  }
  const bodyweights: BodyweightEntry[] = [];
  for (let d = 0; d < weeks * 7; d += 3) {
    const t = new Date(start + d * DAY);
    const date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    bodyweights.push({ id: newId(), updatedAt: now, date, weightKg: Math.round((82 - d * 0.03 + Math.sin(d) * 0.4) * 10) / 10 });
  }
  return { workouts, templates, bodyweights };
}
