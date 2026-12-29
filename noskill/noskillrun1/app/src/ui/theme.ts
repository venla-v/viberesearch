import { useColorScheme } from 'react-native';

/**
 * Light and dark palettes (NFR-4). Text/background pairs meet WCAG AA
 * contrast (≥ 4.5:1) for use in bright or dim gyms (NFR-2, NFR-6).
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
  onSuccess: string;
  warning: string;
  chart: string[];
  band: string;
}

export const light: Theme = {
  dark: false,
  bg: '#F4F5F7',
  card: '#FFFFFF',
  cardAlt: '#E9ECF1',
  border: '#C9CED6',
  text: '#11151C',
  muted: '#4B5563',
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  onDanger: '#FFFFFF',
  success: '#15803D',
  onSuccess: '#FFFFFF',
  warning: '#92400E',
  chart: ['#1D4ED8', '#C2410C', '#15803D', '#7C3AED'],
  band: 'rgba(194,65,12,0.15)',
};

export const dark: Theme = {
  dark: true,
  bg: '#0B0E13',
  card: '#161B22',
  cardAlt: '#222A35',
  border: '#3A4452',
  text: '#F3F4F6',
  muted: '#B4BCC8',
  primary: '#7AA7FF',
  onPrimary: '#0B0E13',
  danger: '#FF8A8A',
  onDanger: '#0B0E13',
  success: '#4ADE80',
  onSuccess: '#0B0E13',
  warning: '#FBBF24',
  chart: ['#7AA7FF', '#FDBA74', '#4ADE80', '#C4B5FD'],
  band: 'rgba(253,186,116,0.18)',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Minimum touch target (Apple HIG 44pt, Material 48dp). */
export const TOUCH = 48;
export const RADIUS = 12;
export const SPACE = 16;
