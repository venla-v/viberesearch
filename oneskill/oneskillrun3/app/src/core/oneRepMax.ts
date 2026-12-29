/**
 * Estimated one-rep max using the Epley formula: 1RM = w × (1 + reps / 30).
 * A single rep returns the weight itself. Zero reps or zero weight give 0.
 * Sets above MAX_RELIABLE_REPS are still estimated but the estimate gets less reliable;
 * we cap reps at that value so very high-rep sets do not inflate the estimate.
 */
export const MAX_RELIABLE_REPS = 12;

export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weightKg;
  const r = Math.min(reps, MAX_RELIABLE_REPS);
  return weightKg * (1 + r / 30);
}
