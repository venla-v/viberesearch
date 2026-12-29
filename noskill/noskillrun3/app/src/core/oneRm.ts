// Estimated one-repetition maximum.
//
// We use the Epley formula, e1RM = w * (1 + reps / 30), which is the most
// widely used estimate and simple to explain. For a single rep the estimate is
// the lifted weight itself. Estimates become unreliable at high rep counts, so
// sets above MAX_RELIABLE_REPS are ignored when computing e1RM.

export const MAX_RELIABLE_REPS = 15;

export function estimateOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || reps === null) return null;
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0 || reps <= 0) return null;
  if (reps > MAX_RELIABLE_REPS) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
