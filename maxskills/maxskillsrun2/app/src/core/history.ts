import { Session, WorkoutSet } from './types';

/** Finished, not deleted, newest first. */
export const finishedSessions = (sessions: Session[]) =>
  sessions.filter(s => !s.deleted && s.endedAt).sort((a, b) => b.startedAt - a.startedAt);

export interface ExercisePerformance {
  sessionId: string;
  date: number;
  sets: WorkoutSet[]; // completed sets only
}

/** Every finished session that contains completed sets of the exercise, newest first (FR-22). */
export function exerciseHistory(sessions: Session[], exerciseId: string): ExercisePerformance[] {
  const out: ExercisePerformance[] = [];
  for (const s of finishedSessions(sessions)) {
    const sets = s.exercises
      .filter(e => e.exerciseId === exerciseId)
      .flatMap(e => e.sets.filter(x => x.completed));
    if (sets.length) out.push({ sessionId: s.id, date: s.startedAt, sets });
  }
  return out;
}

/** The last time the user did this exercise (FR-18). */
export const lastPerformance = (sessions: Session[], exerciseId: string) =>
  exerciseHistory(sessions, exerciseId)[0];
