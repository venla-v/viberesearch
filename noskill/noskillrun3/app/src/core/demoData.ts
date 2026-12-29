// Generates realistic sample history for demos and manual testing
// (development builds only: Settings → Developer → Load demo data).

import { putBodyweight, putTemplate, putWorkout } from './data';
import { DAY_MS, toDateKey } from './dates';
import { newId } from './ids';
import type { AppData, SetEntry, Template, Workout } from './types';

interface Lift {
  exerciseId: string;
  start: number; // kg
  perWeek: number; // kg progress per week
  reps: number;
  sets: number;
}

const DAY_A: Lift[] = [
  { exerciseId: 'bi-squat', start: 80, perWeek: 2.5, reps: 5, sets: 3 },
  { exerciseId: 'bi-bench-press', start: 60, perWeek: 1.25, reps: 5, sets: 3 },
  { exerciseId: 'bi-barbell-row', start: 50, perWeek: 1.25, reps: 8, sets: 3 },
];
const DAY_B: Lift[] = [
  { exerciseId: 'bi-squat', start: 80, perWeek: 2.5, reps: 5, sets: 3 },
  { exerciseId: 'bi-overhead-press', start: 35, perWeek: 0.75, reps: 5, sets: 3 },
  { exerciseId: 'bi-deadlift', start: 100, perWeek: 2.5, reps: 5, sets: 1 },
];

function round25(v: number): number {
  return Math.round(v / 2.5) * 2.5;
}

export function generateDemoData(d: AppData, now: number, weeks = 12): AppData {
  let out = d;
  const templates: Template[] = [
    { name: 'Full body A', lifts: DAY_A },
    { name: 'Full body B', lifts: DAY_B },
  ].map(({ name, lifts }) => ({
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    exercises: lifts.map((l) => ({
      id: newId(),
      exerciseId: l.exerciseId,
      plannedSets: l.sets,
      targetReps: l.reps,
      targetWeight: null,
    })),
  }));
  for (const t of templates) out = putTemplate(out, t);

  let session = 0;
  for (let day = weeks * 7; day >= 1; day--) {
    const date = new Date(now - day * DAY_MS);
    const dow = date.getDay();
    if (dow !== 1 && dow !== 3 && dow !== 5) continue; // Mon / Wed / Fri
    const weeksIn = (weeks * 7 - day) / 7;
    const useA = session % 2 === 0;
    const lifts = useA ? DAY_A : DAY_B;
    date.setHours(17, 30, 0, 0);
    const startedAt = date.getTime();
    const durationMin = 50 + ((session * 7) % 25);
    const w: Workout = {
      id: newId(),
      name: (templates[useA ? 0 : 1] as Template).name,
      templateId: (templates[useA ? 0 : 1] as Template).id,
      startedAt,
      endedAt: startedAt + durationMin * 60000,
      updatedAt: startedAt,
      exercises: lifts.map((l) => {
        // A little noise so the trend fit is realistic.
        const noise = ((session * 13 + l.start) % 5) - 2;
        const weight = round25(l.start + l.perWeek * weeksIn + noise);
        const sets: SetEntry[] = Array.from({ length: l.sets }, (_, i) => ({
          id: newId(),
          reps: i === l.sets - 1 && session % 3 === 0 ? l.reps - 1 : l.reps,
          weight,
          completed: true,
          completedAt: startedAt + (i + 1) * 180000,
        }));
        return { id: newId(), exerciseId: l.exerciseId, sets };
      }),
    };
    out = putWorkout(out, w);
    session++;
  }

  for (let day = weeks * 7; day >= 0; day -= 3) {
    const t = now - day * DAY_MS;
    out = putBodyweight(out, {
      id: newId(),
      date: toDateKey(t),
      weight: Math.round((82 - (weeks * 7 - day) * 0.02 + Math.sin(day) * 0.4) * 10) / 10,
      updatedAt: now,
    });
  }
  return out;
}
