import { useColorScheme } from 'react-native';

/**
 * Light and dark palettes (NFR-2, NFR-4). Text/background pairs meet WCAG AA contrast (≥ 4.5:1).
 * Chart series colours follow the validated reference palette (slot 1 blue, slot 2 orange).
 */
export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  success: string;
  successBg: string;
  warningBg: string;
  input: string;
  series1: string;
  series2: string;
  grid: string;
}

export const light: Theme = {
  dark: false,
  bg: '#F3F4F6',
  card: '#FFFFFF',
  cardAlt: '#F9FAFB',
  border: '#D1D5DB',
  text: '#111827',
  muted: '#4B5563',
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  onDanger: '#FFFFFF',
  success: '#166534',
  successBg: '#DCFCE7',
  warningBg: '#FEF3C7',
  input: '#FFFFFF',
  series1: '#257de0',
  series2: '#f47230',
  grid: '#E5E7EB',
};

export const dark: Theme = {
  dark: true,
  bg: '#0B0F14',
  card: '#161B22',
  cardAlt: '#1F2630',
  border: '#374151',
  text: '#F3F4F6',
  muted: '#B4BCC8',
  primary: '#60A5FA',
  onPrimary: '#0B0F14',
  danger: '#F87171',
  onDanger: '#0B0F14',
  success: '#4ADE80',
  successBg: '#14532D',
  warningBg: '#422006',
  input: '#0F141A',
  series1: '#338ced',
  series2: '#e76624',
  grid: '#2A313B',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const MIN_TOUCH = 48;
