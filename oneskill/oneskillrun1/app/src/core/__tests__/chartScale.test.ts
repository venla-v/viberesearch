import { describe, expect, it } from 'vitest';
import { niceTicks } from '../chartScale';

describe('niceTicks', () => {
  it('always covers the data range', () => {
    for (const [min, max] of [[50, 74], [0, 1], [61.2, 119.9], [0, 2], [80, 80.5], [0.1, 0.13]]) {
      const ticks = niceTicks(min, max);
      expect(ticks[0], `${min}-${max}`).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1], `${min}-${max}`).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
    }
  });
  it('uses round steps', () => {
    expect(niceTicks(50, 74)).toEqual([50, 60, 70, 80]);
    expect(niceTicks(0, 2, 3)).toEqual([0, 1, 2]);
  });
  it('handles a flat series', () => {
    const ticks = niceTicks(80, 80);
    expect(ticks[0]).toBeLessThan(80);
    expect(ticks[ticks.length - 1]).toBeGreaterThan(80);
  });
});
