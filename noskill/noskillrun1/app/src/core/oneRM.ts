/**
 * Estimated one-repetition maximum.
 *
 * Uses the Epley formula, e1RM = w × (1 + reps / 30), which is the most common
 * choice in training apps. A single rep returns the weight itself. Sets above
 * MAX_RELIABLE_REPS are considered too unreliable and return null.
 */
export const MAX_RELIABLE_REPS = 15;

export function estimate1RM(weightKg: number | null | undefined, reps: number | null | undefined): number | null {
  if (weightKg == null || reps == null) return null;
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0 || reps < 1) return null;
  if (reps > MAX_RELIABLE_REPS) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
