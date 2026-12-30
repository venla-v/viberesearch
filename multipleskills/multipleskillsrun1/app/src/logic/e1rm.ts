/** Epley estimate of one-rep max. */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}
