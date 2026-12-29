/**
 * Estimated one-repetition maximum (Epley formula):  e1RM = w × (1 + reps / 30)
 * A single rep returns the weight itself. Sets with 0 reps or no weight have no estimate.
 * Above MAX_RELIABLE_REPS the formula becomes unreliable, so such sets are excluded.
 */
export const MAX_RELIABLE_REPS = 15;

export function estimateOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null) return null;
  if (weightKg <= 0 || reps <= 0) return null;
  if (reps > MAX_RELIABLE_REPS) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
