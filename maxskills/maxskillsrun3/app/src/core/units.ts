import type { Unit } from './types';

export const LB_PER_KG = 2.2046226218;

export const toDisplay = (kg: number, unit: Unit) => Math.round((unit === 'lb' ? kg * LB_PER_KG : kg) * 10) / 10;
export const fromDisplay = (value: number, unit: Unit) => (unit === 'lb' ? value / LB_PER_KG : value);
export const formatWeight = (kg: number, unit: Unit) => `${toDisplay(kg, unit)} ${unit}`;

// Accepts "60", "60.5" and "60,5" (comma decimals are common in the EU). Returns null when not a number.
export function parseNumber(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
}
