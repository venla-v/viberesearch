import { useColorScheme } from 'react-native';

/** Light and dark palettes (NFR-4) with WCAG AA contrast for text on backgrounds (NFR-2, NFR-6). */
const light = {
  bg: '#F4F5F7',
  card: '#FFFFFF',
  text: '#111418',
  textMuted: '#4A5260',
  border: '#C9CED6',
  primary: '#0B57D0',
  onPrimary: '#FFFFFF',
  danger: '#B3261E',
  onDanger: '#FFFFFF',
  success: '#146C2E',
  onSuccess: '#FFFFFF',
  inputBg: '#FFFFFF',
  chart: ['#0B57D0', '#B3261E', '#146C2E', '#7C4DFF'],
  highlight: '#FFF4CE',
  onHighlight: '#3D2E00',
};

const dark: typeof light = {
  bg: '#0F1115',
  card: '#1A1D23',
  text: '#F2F4F7',
  textMuted: '#B4BCC8',
  border: '#3A404A',
  primary: '#8AB4F8',
  onPrimary: '#0B1A33',
  danger: '#F2B8B5',
  onDanger: '#3A0A07',
  success: '#7FD89A',
  onSuccess: '#05250F',
  inputBg: '#23272F',
  chart: ['#8AB4F8', '#F2B8B5', '#7FD89A', '#CDB8FF'],
  highlight: '#4A3B00',
  onHighlight: '#FFE9A6',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Minimum touch target (Apple HIG 44pt, Material 48dp); larger for primary gym controls. */
export const TOUCH = 48;
export const TOUCH_LARGE = 56;
