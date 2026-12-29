import type { WeightUnit } from './types';

export const KG_PER_LB = 0.45359237;

export function kgToUnit(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function unitToKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Rounds to at most `decimals` decimals and drops trailing zeros. */
export function roundTo(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatWeight(kg: number | null | undefined, unit: WeightUnit, withUnit = true): string {
  if (kg == null || Number.isNaN(kg)) return '–';
  const v = roundTo(kgToUnit(kg, unit), unit === 'kg' ? 2 : 1);
  return withUnit ? `${v} ${unit}` : `${v}`;
}

/**
 * Parses user input like "82,5" or "82.5" into a non-negative number.
 * Returns null for empty or invalid input.
 */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (s === '') return null;
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseReps(input: string): number | null {
  const s = input.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  return n >= 0 && n <= 1000 ? n : null;
}
