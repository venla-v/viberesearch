/**
 * Estimated one-repetition maximum (Epley formula: w × (1 + reps / 30)).
 * A single rep returns the weight itself. Estimates are only computed for 1–12 reps, where the
 * formula is reasonably accurate; higher-rep sets return null so they don't distort progress.
 */
export const MAX_REPS_FOR_E1RM = 12;

export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (!(weightKg > 0) || !(reps >= 1) || reps > MAX_REPS_FOR_E1RM) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
