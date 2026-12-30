import type { Session, TemplateItem, WorkoutSet } from './types';

const newSetId = () => Math.random().toString(36).slice(2, 12);

export const finished = (sessions: Session[]) =>
  sessions.filter((s) => !s.deleted && s.endedAt != null).sort((a, b) => b.startedAt - a.startedAt);

// The most recent finished workout that included this exercise (FR-18).
export function lastPerformance(sessions: Session[], exerciseId: string, before = Infinity) {
  for (const s of finished(sessions)) {
    if (s.startedAt >= before) continue;
    const e = s.exercises.find((x) => x.exerciseId === exerciseId && x.sets.length > 0);
    if (e) return { session: s, sets: e.sets };
  }
  return null;
}

// Pre-fill new sets from last time (FR-19); planned template values fill in when there is no history (FR-5).
export function prefillSets(previous: WorkoutSet[], planned?: TemplateItem): WorkoutSet[] {
  const count = planned?.sets ?? (previous.length || 1);
  return Array.from({ length: count }, (_, i) => {
    const p = previous[Math.min(i, previous.length - 1)];
    return {
      id: newSetId(),
      reps: p?.reps ?? planned?.reps ?? 8,
      weight: p?.weight ?? planned?.weight ?? 0,
      done: false,
    };
  });
}

// Every finished performance of one exercise, newest first (FR-22).
export function exerciseHistory(sessions: Session[], exerciseId: string) {
  return finished(sessions).flatMap((s) =>
    s.exercises.filter((e) => e.exerciseId === exerciseId).map((e) => ({ session: s, sets: e.sets })),
  );
}

export function summarizeSets(sets: WorkoutSet[], fmt: (kg: number) => string): string {
  return sets.map((s) => `${s.reps} × ${fmt(s.weight)}`).join(', ');
}
