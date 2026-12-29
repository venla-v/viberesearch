import type { WeightUnit } from './types';

export const KG_PER_LB = 0.45359237;

export function kgToUnit(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function unitToKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Round to a sensible display precision (0.1 for kg/lb, trailing zeros removed). */
export function roundForDisplay(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatWeight(kg: number | null | undefined, unit: WeightUnit, withUnit = true): string {
  if (kg == null || Number.isNaN(kg)) return '–';
  const v = roundForDisplay(kgToUnit(kg, unit));
  return withUnit ? `${v} ${unit}` : String(v);
}

/**
 * Parse a user-typed weight in the display unit and return kilograms.
 * Accepts comma decimals ("62,5"). Returns null for empty input, NaN for invalid.
 */
export function parseWeightInput(text: string, unit: WeightUnit): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const v = Number(t);
  if (!Number.isFinite(v) || v < 0) return NaN;
  return unitToKg(v, unit);
}

export function parseRepsInput(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  const v = Number(t);
  if (!Number.isInteger(v) || v < 0) return NaN;
  return v;
}

export function formatDuration(sec: number | null | undefined): string {
  if (sec == null || sec < 0) return '–';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}
