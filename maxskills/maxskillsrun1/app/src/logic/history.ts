import type { Session, WorkoutSet } from '../types';

export type ExercisePerformance = { session: Session; sets: WorkoutSet[]; note?: string };
/** The session being logged or edited: only sessions started before it count as "previous". */
type Current = { id: string; startedAt: number };

/** Every finished session that includes the exercise, newest first. Prefers completed sets when any exist. */
export function exerciseHistory(sessions: Session[], exerciseId: string, current?: Current): ExercisePerformance[] {
  return sessions
    .filter((s) => !s.deleted && (!current || (s.id !== current.id && s.startedAt < current.startedAt)))
    .sort((a, b) => b.startedAt - a.startedAt)
    .flatMap((session) => {
      const entries = session.exercises.filter((e) => e.exerciseId === exerciseId);
      if (!entries.length) return [];
      const all = entries.flatMap((e) => e.sets);
      const done = all.filter((s) => s.completed);
      const note = entries.map((e) => e.note).filter(Boolean).join(' · ') || undefined;
      return [{ session, sets: done.length ? done : all, note }];
    });
}

/** FR-18: the sets from the last time the user did this exercise. */
export const lastPerformance = (sessions: Session[], exerciseId: string, current?: Current) =>
  exerciseHistory(sessions, exerciseId, current)[0];

/**
 * FR-20: a set is a personal best when no earlier completed set had at least the same weight and at least the
 * same reps. The first time an exercise is done is not a "beat".
 */
export function isPersonalBest(sessions: Session[], exerciseId: string, set: { weight: number; reps: number }, current?: Current) {
  if (set.reps <= 0) return false;
  const prior = exerciseHistory(sessions, exerciseId, current).flatMap((h) => h.sets.filter((s) => s.completed));
  return prior.length > 0 && !prior.some((p) => p.weight >= set.weight && p.reps >= set.reps);
}
