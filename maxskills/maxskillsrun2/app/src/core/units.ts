import { Unit } from './types';

export const LB_PER_KG = 2.20462262;

export const toDisplay = (kg: number, unit: Unit) => (unit === 'kg' ? kg : kg * LB_PER_KG);
export const fromDisplay = (value: number, unit: Unit) => (unit === 'kg' ? value : value / LB_PER_KG);

/** Rounded for display: one decimal, trailing ".0" dropped. */
export const formatWeight = (kg: number, unit: Unit) => `${+toDisplay(kg, unit).toFixed(1)}`;

/** Parse user input ("82,5" or "82.5"); returns NaN for junk. */
export const parseNumber = (s: string) => {
  const t = s.trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
};

/** Typical plate step for the +/- buttons. */
export const weightStep = (unit: Unit) => (unit === 'kg' ? 2.5 : 5);
