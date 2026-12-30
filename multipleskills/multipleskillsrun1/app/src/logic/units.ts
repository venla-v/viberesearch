import type { Unit } from './types';
const LB = 2.20462;
export const toDisplay = (kg: number, u: Unit) => (u === 'lb' ? Math.round(kg * LB * 10) / 10 : kg);
export const fromDisplay = (v: number, u: Unit) => (u === 'lb' ? v / LB : v);
