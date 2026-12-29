import { useColorScheme } from 'react-native';

/**
 * Colour palette for light and dark mode (NFR-4). Text/background pairs meet
 * WCAG 2.1 AA contrast (≥ 4.5:1) for normal text (NFR-2, NFR-6).
 */
export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  success: string;
  onSuccess: string;
  inputBg: string;
  chart: { a: string; b: string; grid: string; bar: string };
  highlight: string;
}

export const light: Theme = {
  dark: false,
  bg: '#F2F4F7',
  card: '#FFFFFF',
  border: '#C9CED6',
  text: '#101418',
  textMuted: '#4A5361',
  primary: '#1849C6',
  onPrimary: '#FFFFFF',
  danger: '#B3261E',
  onDanger: '#FFFFFF',
  success: '#146C2E',
  onSuccess: '#FFFFFF',
  inputBg: '#FFFFFF',
  chart: { a: '#1849C6', b: '#B54708', grid: '#DDE1E7', bar: '#1849C6' },
  highlight: '#FFF4CE',
};

export const dark: Theme = {
  dark: true,
  bg: '#0B0E12',
  card: '#171B21',
  border: '#3A424E',
  text: '#F2F4F7',
  textMuted: '#B0B8C4',
  primary: '#7EA6FF',
  onPrimary: '#0B0E12',
  danger: '#FF8A80',
  onDanger: '#0B0E12',
  success: '#6DD58C',
  onSuccess: '#0B0E12',
  inputBg: '#0F1318',
  chart: { a: '#7EA6FF', b: '#FFB570', grid: '#2A313B', bar: '#7EA6FF' },
  highlight: '#3D3415',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Minimum touch target size (WCAG 2.5.5 / platform guidelines). */
export const TOUCH = 48;
