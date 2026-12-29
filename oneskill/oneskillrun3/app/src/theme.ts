import { useColorScheme } from 'react-native';
import { useStore } from './state/store';

/**
 * Colours chosen for WCAG AA contrast in both modes (NFR-2, NFR-4, NFR-6).
 * Meaning is never carried by colour alone: completed sets also show a ✓ and text,
 * chart series differ by line style and marker shape.
 */
export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  success: string;
  onSuccess: string;
  warningBg: string;
  warningText: string;
  chart: [string, string, string];
}

const light: Theme = {
  dark: false,
  bg: '#F3F4F6',
  card: '#FFFFFF',
  cardAlt: '#E5E7EB',
  text: '#111827',
  textMuted: '#4B5563',
  border: '#D1D5DB',
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  onDanger: '#FFFFFF',
  success: '#15803D',
  onSuccess: '#FFFFFF',
  warningBg: '#FEF3C7',
  warningText: '#78350F',
  chart: ['#1D4ED8', '#B45309', '#6D28D9'],
};

const dark: Theme = {
  dark: true,
  bg: '#0B0F14',
  card: '#161B22',
  cardAlt: '#232A33',
  text: '#F3F4F6',
  textMuted: '#A8B0BC',
  border: '#374151',
  primary: '#60A5FA',
  onPrimary: '#0B0F14',
  danger: '#F87171',
  onDanger: '#0B0F14',
  success: '#4ADE80',
  onSuccess: '#0B0F14',
  warningBg: '#422006',
  warningText: '#FDE68A',
  chart: ['#338CED', '#E76624', '#9887EF'],
};

export function useTheme(): Theme {
  const system = useColorScheme();
  const pref = useStore((s) => s.collections.settings.settings?.theme ?? 'system');
  const isDark = pref === 'system' ? system === 'dark' : pref === 'dark';
  return isDark ? dark : light;
}

export const MIN_TOUCH = 48;
