import type { WeightUnit } from './types';

export const LB_PER_KG = 2.20462262185;

export function kgToLb(kg: number): number {
  return kg * LB_PER_KG;
}

export function lbToKg(lb: number): number {
  return lb / LB_PER_KG;
}

/** Converts a stored kg value to the display unit, rounded to 0.1 (avoids 60 kg showing as 132.27735 lb). */
export function toDisplay(kg: number, unit: WeightUnit): number {
  const v = unit === 'kg' ? kg : kgToLb(kg);
  return Math.round(v * 10) / 10;
}

/** Converts user input in the display unit to kg for storage. */
export function fromDisplay(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : lbToKg(value);
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  const v = toDisplay(kg, unit);
  return `${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)} ${unit}`;
}

/** Default increment for +/- buttons in the given unit. */
export function weightStep(unit: WeightUnit): number {
  return unit === 'kg' ? 2.5 : 5;
}

/** Parses a user-typed number, accepting a comma as decimal separator. Returns null for invalid input. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
