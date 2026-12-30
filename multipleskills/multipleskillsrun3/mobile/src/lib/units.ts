import type { Unit } from './types';

export const LB_PER_KG = 2.20462262;

export const toDisplay = (kg: number, unit: Unit) => (unit === 'lb' ? kg * LB_PER_KG : kg);
export const fromDisplay = (value: number, unit: Unit) => (unit === 'lb' ? value / LB_PER_KG : value);

/** Rounds to at most one decimal and drops a trailing ".0". */
export const formatWeight = (kg: number | null | undefined, unit: Unit) =>
  kg == null ? '' : String(Math.round(toDisplay(kg, unit) * 10) / 10);

/** Parses user input ("62,5" or "62.5"); returns null for empty/invalid/negative input. */
export function parseNumber(text: string): number | null {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
}
