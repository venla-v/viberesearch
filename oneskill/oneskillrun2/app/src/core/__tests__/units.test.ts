import { describe, expect, it } from 'vitest';
import { formatWeight, fromDisplay, kgToLb, lbToKg, parseNumber, toDisplay } from '../units';
import { estimateOneRm } from '../oneRm';

describe('units', () => {
  it('converts kg <-> lb', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 2);
    expect(lbToKg(220.462262185)).toBeCloseTo(100, 6);
    expect(fromDisplay(toDisplay(60, 'lb'), 'lb')).toBeCloseTo(60, 1);
  });
  it('formats for display', () => {
    expect(formatWeight(60, 'kg')).toBe('60 kg');
    expect(formatWeight(62.5, 'kg')).toBe('62.5 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
  });
  it('parses user input with comma decimals and rejects junk', () => {
    expect(parseNumber('62,5')).toBe(62.5);
    expect(parseNumber(' 8 ')).toBe(8);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-5')).toBeNull();
  });
});

describe('estimated 1RM (Epley)', () => {
  it('returns the weight for a single rep', () => {
    expect(estimateOneRm(100, 1)).toBe(100);
  });
  it('applies w * (1 + reps/30)', () => {
    expect(estimateOneRm(100, 10)).toBeCloseTo(133.333, 3);
    expect(estimateOneRm(60, 5)).toBeCloseTo(70, 6);
  });
  it('caps reps at 12 for reliability', () => {
    expect(estimateOneRm(50, 20)).toBeCloseTo(estimateOneRm(50, 12), 6);
  });
  it('returns 0 for zero/invalid input', () => {
    expect(estimateOneRm(0, 5)).toBe(0);
    expect(estimateOneRm(100, 0)).toBe(0);
    expect(estimateOneRm(NaN, 5)).toBe(0);
  });
});
