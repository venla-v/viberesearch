/**
 * Two selected palettes (not an automatic flip). Text colours meet WCAG AA (≥ 4.5:1)
 * on their surfaces; the accent is used for primary actions with a label or icon, never alone.
 */
export interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  danger: string;
  onDanger: string;
  record: string;
  /** Chart series: slot 1 (blue) = estimated 1RM / main series; slot 2 (orange) = top set. */
  series1: string;
  series2: string;
  grid: string;
}

export const light: Palette = {
  bg: '#F3F3F0',
  surface: '#FFFFFF',
  surface2: '#E9E9E4',
  border: '#CFCFC8',
  text: '#151515',
  textMuted: '#55554F',
  accent: '#17703F',
  onAccent: '#FFFFFF',
  accentSoft: '#DCEFE3',
  danger: '#B3261E',
  onDanger: '#FFFFFF',
  record: '#8A5A00',
  series1: '#257de0',
  series2: '#f47230',
  grid: '#E6E6E1',
};

export const dark: Palette = {
  bg: '#0E0F0F',
  surface: '#191A1A',
  surface2: '#262727',
  border: '#3A3B3B',
  text: '#F2F2EE',
  textMuted: '#ABABA5',
  accent: '#43D68E',
  onAccent: '#06210F',
  accentSoft: '#163525',
  danger: '#FF8A80',
  onDanger: '#2B0000',
  record: '#F5C451',
  series1: '#338ced',
  series2: '#e76624',
  grid: '#2A2B2B',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;
/** Minimum touch target (NFR-2). */
export const TOUCH = 48;
