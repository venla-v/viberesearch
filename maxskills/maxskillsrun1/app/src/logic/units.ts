import type { Unit } from '../types';

const LB_PER_KG = 2.20462262;

export const kgToUnit = (kg: number, unit: Unit) => (unit === 'lb' ? kg * LB_PER_KG : kg);
export const unitToKg = (v: number, unit: Unit) => (unit === 'lb' ? v / LB_PER_KG : v);
/** Display value rounded to 0.01 with trailing zeros removed. */
export const formatWeight = (kg: number, unit: Unit) => String(Math.round(kgToUnit(kg, unit) * 100) / 100);
