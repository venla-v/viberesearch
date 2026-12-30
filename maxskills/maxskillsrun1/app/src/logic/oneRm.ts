/** Estimated one-rep max, Epley formula: w × (1 + reps/30). Swap the formula here to change it everywhere (NFR-33). */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}
