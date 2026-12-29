import type { WeightUnit } from './types';

export const KG_PER_LB = 0.45359237;

export function kgToUnit(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function unitToKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Display a kg value in the chosen unit, rounded to 0.1 and without trailing zeros. */
export function formatWeight(kg: number, unit: WeightUnit, withUnit = true): string {
  const v = Math.round(kgToUnit(kg, unit) * 10) / 10;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return withUnit ? `${s} ${unit}` : s;
}

/** Parse user input like "82,5" or "82.5" into a non-negative number, or null if invalid. */
export function parseNumber(input: string): number | null {
  const t = input.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}
