import { estimate1RM } from './oneRm';
import type { LoggedSet, Session } from './types';

export function liveSessions(sessions: Record<string, Session> | Session[]): Session[] {
  const list = Array.isArray(sessions) ? sessions : Object.values(sessions);
  return list.filter((s) => !s.deleted).sort((a, b) => b.startedAt - a.startedAt);
}

export function isCountable(set: LoggedSet): boolean {
  return set.completed && (set.reps ?? 0) > 0;
}

export interface Performance {
  sessionId: string;
  date: number;
  sets: LoggedSet[];
}

/**
 * The sets from the most recent finished workout that contained this exercise with at least one
 * completed set (FR-18). If the exercise appeared twice in that workout, its sets are combined.
 */
export function lastPerformance(
  exerciseId: string,
  sessions: Record<string, Session> | Session[],
  opts: { excludeSessionId?: string; before?: number } = {},
): Performance | null {
  for (const s of liveSessions(sessions)) {
    if (s.id === opts.excludeSessionId) continue;
    if (opts.before !== undefined && s.startedAt >= opts.before) continue;
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter(isCountable));
    if (sets.length) return { sessionId: s.id, date: s.startedAt, sets };
  }
  return null;
}

export interface ExerciseHistoryEntry {
  sessionId: string;
  sessionName: string;
  date: number;
  sets: LoggedSet[];
  topSetKg: number;
  bestE1RMKg: number | null;
  totalReps: number;
  volumeKg: number;
}

export function summarizeSets(sets: LoggedSet[]) {
  let topSetKg = 0;
  let bestE1RMKg: number | null = null;
  let totalReps = 0;
  let volumeKg = 0;
  for (const set of sets) {
    const w = set.weightKg ?? 0;
    const r = set.reps ?? 0;
    topSetKg = Math.max(topSetKg, w);
    totalReps += r;
    volumeKg += w * r;
    const e = estimate1RM(w, r);
    if (e !== null && (bestE1RMKg === null || e > bestE1RMKg)) bestE1RMKg = e;
  }
  return { topSetKg, bestE1RMKg, totalReps, volumeKg };
}

/** Full history of one exercise, newest first (FR-22). Only completed sets are included. */
export function exerciseHistory(exerciseId: string, sessions: Record<string, Session> | Session[]): ExerciseHistoryEntry[] {
  const out: ExerciseHistoryEntry[] = [];
  for (const s of liveSessions(sessions)) {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter(isCountable));
    if (!sets.length) continue;
    out.push({ sessionId: s.id, sessionName: s.name, date: s.startedAt, sets, ...summarizeSets(sets) });
  }
  return out;
}

export interface PersonalBests {
  maxWeightKg: number;
  maxE1RMKg: number;
  /** All previous completed sets, for "most reps at this weight" checks. */
  sets: LoggedSet[];
}

export function personalBests(
  exerciseId: string,
  sessions: Record<string, Session> | Session[],
  opts: { excludeSessionId?: string; before?: number } = {},
): PersonalBests | null {
  const sets: LoggedSet[] = [];
  for (const s of liveSessions(sessions)) {
    if (s.id === opts.excludeSessionId) continue;
    if (opts.before !== undefined && s.startedAt >= opts.before) continue;
    for (const e of s.exercises) if (e.exerciseId === exerciseId) sets.push(...e.sets.filter(isCountable));
  }
  if (!sets.length) return null;
  let maxWeightKg = 0;
  let maxE1RMKg = 0;
  for (const set of sets) {
    maxWeightKg = Math.max(maxWeightKg, set.weightKg ?? 0);
    maxE1RMKg = Math.max(maxE1RMKg, estimate1RM(set.weightKg ?? 0, set.reps ?? 0) ?? 0);
  }
  return { maxWeightKg, maxE1RMKg, sets };
}

export type BestKind = 'weight' | 'reps' | 'e1rm';

/**
 * Which previous bests a completed set beats (FR-20): heavier than ever, more reps than ever at
 * this weight or heavier, or a higher estimated 1RM. Returns [] when there is no history to beat.
 */
export function newBests(set: LoggedSet, bests: PersonalBests | null): BestKind[] {
  if (!bests || !isCountable(set)) return [];
  const w = set.weightKg ?? 0;
  const r = set.reps ?? 0;
  const out: BestKind[] = [];
  if (w > bests.maxWeightKg) out.push('weight');
  else {
    const prevReps = bests.sets.filter((s) => (s.weightKg ?? 0) >= w).map((s) => s.reps ?? 0);
    if (prevReps.length && r > Math.max(...prevReps)) out.push('reps');
  }
  const e = estimate1RM(w, r);
  if (e !== null && e > bests.maxE1RMKg + 1e-9) out.push('e1rm');
  return out;
}
