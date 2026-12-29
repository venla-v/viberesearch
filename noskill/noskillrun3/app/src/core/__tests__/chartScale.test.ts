import { describe, expect, it } from 'vitest';
import { niceTicks } from '../chartScale';

describe('niceTicks', () => {
  it('covers the data range with round steps', () => {
    for (const [min, max] of [
      [75, 128],
      [0, 7],
      [60.5, 61],
      [1000, 4321],
      [0, 1],
    ] as const) {
      const ticks = niceTicks(min, max);
      expect(ticks[0]!).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1]!).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(12);
    }
    expect(niceTicks(75, 128)).toEqual([60, 80, 100, 120, 140]);
  });
  it('handles a single value', () => {
    const ticks = niceTicks(100, 100);
    expect(ticks[0]!).toBeLessThan(100);
    expect(ticks[ticks.length - 1]!).toBeGreaterThan(100);
  });
});
