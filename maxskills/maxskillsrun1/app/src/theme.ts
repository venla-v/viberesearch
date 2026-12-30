import { useColorScheme } from 'react-native';

// Contrast: text pairs here meet WCAG AA (>= 4.5:1) on their surfaces in both modes.
const light = {
  bg: '#f4f5f7', card: '#ffffff', text: '#15171a', muted: '#555b63', border: '#d5d8dd',
  primary: '#1b5fc1', primaryText: '#ffffff', danger: '#b3261e', success: '#1a7f37', input: '#ffffff',
  series1: '#257de0', series2: '#f47230',
};
const dark: typeof light = {
  bg: '#101214', card: '#1b1e22', text: '#eef0f2', muted: '#a6adb6', border: '#33383f',
  primary: '#5c9cf5', primaryText: '#0b0d10', danger: '#ff8a80', success: '#5fd17a', input: '#24282d',
  series1: '#338ced', series2: '#e76624',
};
export type Theme = typeof light;

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
