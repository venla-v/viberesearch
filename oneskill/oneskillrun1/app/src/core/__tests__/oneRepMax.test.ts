import { describe, expect, it } from 'vitest';
import { estimateOneRepMax, MAX_RELIABLE_REPS } from '../oneRepMax';
import { formatWeight, kgToUnit, parseDecimal, parseReps, unitToKg } from '../units';

describe('estimateOneRepMax (Epley)', () => {
  it('returns the weight itself for a single rep', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });
  it('applies w * (1 + reps/30)', () => {
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimateOneRepMax(60, 10)).toBeCloseTo(80, 6);
  });
  it('returns null for missing, zero or unreliable input', () => {
    expect(estimateOneRepMax(null, 5)).toBeNull();
    expect(estimateOneRepMax(100, null)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(100, MAX_RELIABLE_REPS + 1)).toBeNull();
    expect(estimateOneRepMax(100, MAX_RELIABLE_REPS)).not.toBeNull();
  });
  it('is monotonic in reps and weight', () => {
    expect(estimateOneRepMax(100, 6)!).toBeGreaterThan(estimateOneRepMax(100, 5)!);
    expect(estimateOneRepMax(105, 5)!).toBeGreaterThan(estimateOneRepMax(100, 5)!);
  });
});

describe('units', () => {
  it('converts kg <-> lb round trip', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.462, 3);
    expect(unitToKg(kgToUnit(82.5, 'lb'), 'lb')).toBeCloseTo(82.5, 9);
    expect(kgToUnit(50, 'kg')).toBe(50);
  });
  it('formats weights in the chosen unit', () => {
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
    expect(formatWeight(null, 'kg')).toBe('–');
    expect(formatWeight(82.5, 'kg', false)).toBe('82.5');
  });
  it('parses decimals with comma or dot', () => {
    expect(parseDecimal('82,5')).toBe(82.5);
    expect(parseDecimal(' 100 ')).toBe(100);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('-5')).toBeNull();
    expect(parseDecimal('.')).toBeNull();
  });
  it('parses reps as whole numbers', () => {
    expect(parseReps('8')).toBe(8);
    expect(parseReps('8.5')).toBeNull();
    expect(parseReps('')).toBeNull();
  });
});
