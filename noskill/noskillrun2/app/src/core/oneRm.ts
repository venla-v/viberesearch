/**
 * Estimated one-rep max using the Epley formula: w × (1 + reps / 30).
 * A single rep returns the weight itself. Sets above MAX_REPS_FOR_E1RM are too unreliable
 * for a max estimate and return null.
 */
export const MAX_REPS_FOR_E1RM = 15;

export function estimate1RM(weightKg: number, reps: number): number | null {
  if (!(weightKg > 0) || !(reps >= 1) || reps > MAX_REPS_FOR_E1RM) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
