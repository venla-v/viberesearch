import type { Unit } from './types';

export const LB_PER_KG = 2.2046226218;

export const kgToUnit = (kg: number, unit: Unit) => (unit === 'kg' ? kg : kg * LB_PER_KG);
export const unitToKg = (value: number, unit: Unit) => (unit === 'kg' ? value : value / LB_PER_KG);

/** Round to at most 2 decimals for display, dropping trailing zeros: 102.5, 225, 61.25. */
export function formatNumber(n: number, maxDecimals = 2): string {
  const f = 10 ** maxDecimals;
  return String(Math.round(n * f) / f);
}

export function formatWeight(kg: number | null | undefined, unit: Unit, withUnit = true): string {
  if (kg == null) return '–';
  const s = formatNumber(kgToUnit(kg, unit), 1);
  return withUnit ? `${s} ${unit}` : s;
}

/** Parse user input like "62,5" or "62.5". Returns null for empty/invalid/negative input. */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!s || !/^\d*\.?\d*$/.test(s) || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseReps(input: string): number | null {
  const s = input.trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  return Number(s);
}
