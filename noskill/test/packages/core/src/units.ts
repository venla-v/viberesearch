import type { WeightUnit } from './types';

export const LB_PER_KG = 2.2046226218;

export function kgToUnit(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg * LB_PER_KG;
}

export function unitToKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value / LB_PER_KG;
}

/** Rounds to at most 2 decimals and drops trailing zeros, e.g. 102.5, 80, 225. */
export function roundWeight(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Display value of a stored kilogram weight in the user's unit. */
export function displayWeight(kg: number, unit: WeightUnit): number {
  return roundWeight(kgToUnit(kg, unit));
}

/** Parses user input such as "82,5" or "82.5". Returns null for invalid or negative input. */
export function parseNumberInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
