import { describe, expect, it } from 'vitest';
import { estimateOneRepMax } from '../oneRepMax';
import { formatWeight, kgToUnit, parseDecimal, parseReps, unitToKg } from '../units';

describe('estimated 1RM (Epley)', () => {
  it('returns the weight for a single rep', () => expect(estimateOneRepMax(100, 1)).toBe(100));
  it('applies weight × (1 + reps/30)', () => {
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimateOneRepMax(60, 5)).toBeCloseTo(70, 5);
  });
  it('returns null for missing or non-positive input', () => {
    expect(estimateOneRepMax(null, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });
});

describe('units', () => {
  it('converts kg ↔ lb round trip', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.46, 2);
    expect(unitToKg(kgToUnit(102.5, 'lb'), 'lb')).toBeCloseTo(102.5, 9);
    expect(kgToUnit(80, 'kg')).toBe(80);
  });
  it('formats weights', () => {
    expect(formatWeight(102.5, 'kg')).toBe('102.5 kg');
    expect(formatWeight(unitToKg(225, 'lb'), 'lb')).toBe('225 lb');
    expect(formatWeight(null, 'kg')).toBe('–');
  });
  it('parses decimals with comma or dot and rejects junk', () => {
    expect(parseDecimal('62,5')).toBe(62.5);
    expect(parseDecimal(' 80 ')).toBe(80);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('-5')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseReps('8')).toBe(8);
    expect(parseReps('8.5')).toBeNull();
  });
});
