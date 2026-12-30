/**
 * Estimated one-repetition maximum, Epley formula: weight × (1 + reps / 30).
 * A single rep returns the weight itself. Returns null when the set has no
 * usable weight or reps. Estimates above ~12 reps are rough; we still compute them.
 */
export function estimateOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null || weightKg <= 0 || reps <= 0) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
