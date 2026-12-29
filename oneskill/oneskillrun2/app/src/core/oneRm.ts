/**
 * Estimated one-repetition maximum (Epley formula): 1RM = w * (1 + reps / 30).
 * A single rep returns the weight itself. Estimates beyond ~12 reps are unreliable,
 * so reps are capped at MAX_RELIABLE_REPS for the estimate.
 */
export const MAX_RELIABLE_REPS = 12;

export function estimateOneRm(weightKg: number, reps: number): number {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weightKg;
  const r = Math.min(reps, MAX_RELIABLE_REPS);
  return weightKg * (1 + r / 30);
}
