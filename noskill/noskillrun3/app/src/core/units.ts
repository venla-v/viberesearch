import type { WeightUnit } from './types';

export const KG_PER_LB = 0.45359237;

export function kgToUnit(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function unitToKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Round to at most `decimals` places and drop trailing zeros. */
export function roundTo(value: number, decimals = 1): number {
  const f = Math.pow(10, decimals);
  return Math.round(value * f) / f;
}

/** Format a kg value for display in the chosen unit, e.g. "62.5 kg". */
export function formatWeight(kg: number | null | undefined, unit: WeightUnit, withUnit = true): string {
  if (kg === null || kg === undefined || Number.isNaN(kg)) return '–';
  const v = roundTo(kgToUnit(kg, unit), unit === 'kg' ? 2 : 1);
  return withUnit ? `${v} ${unit}` : `${v}`;
}

/** Increment used by +/- steppers in the given unit. */
export function weightStep(unit: WeightUnit): number {
  return unit === 'kg' ? 2.5 : 5;
}

/**
 * Parse user-typed numbers, accepting both "62.5" and "62,5".
 * Returns null for empty/invalid input. Negative values are rejected.
 */
export function parseNumberInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === '.') return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}
