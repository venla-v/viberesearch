import type { Unit } from './types';

export const KG_PER_LB = 0.45359237;

export function kgToUnit(kg: number, unit: Unit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function unitToKg(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Rounds to at most `decimals` places and drops trailing zeros. */
export function round(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatWeight(kg: number | null | undefined, unit: Unit, withUnit = true, decimals?: number): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '–';
  const v = round(kgToUnit(kg, unit), decimals ?? (unit === 'kg' ? 2 : 1));
  return withUnit ? `${v} ${unit}` : String(v);
}

/** Default increment for the +/- buttons. */
export function weightStep(unit: Unit): number {
  return unit === 'kg' ? 2.5 : 5;
}

/** Parses user input like "82,5" or "82.5". Returns null for empty/invalid input. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
