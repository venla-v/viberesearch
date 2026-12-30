/** Epley estimate of one-rep max. Returns null when there is nothing to estimate from. */
export function estimate1RM(weight: number | null | undefined, reps: number | null | undefined): number | null {
  if (weight == null || reps == null || reps < 1) return null;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}
