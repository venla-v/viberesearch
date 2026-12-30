import { useColorScheme } from 'react-native';

// Contrast-checked pairs: text on bg/card >= 7:1, primary buttons (white text) >= 4.5:1.
const light = {
  bg: '#f2f2f7', card: '#ffffff', text: '#111111', muted: '#555555', border: '#d0d0d6',
  primary: '#1f5fbf', onPrimary: '#ffffff', danger: '#b3261e', success: '#1b7a36', input: '#f7f7fa',
  series1: '#257de0', series2: '#f47230', grid: '#e3e3e8',
};
const dark: typeof light = {
  bg: '#000000', card: '#1c1c1e', text: '#f2f2f2', muted: '#b0b0b5', border: '#3a3a3c',
  primary: '#4d8ef0', onPrimary: '#000000', danger: '#ff6b5e', success: '#4cd473', input: '#2c2c2e',
  series1: '#338ced', series2: '#e76624', grid: '#2e2e30',
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
