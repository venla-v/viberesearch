import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import type { ThemePref } from './core/types';

export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  danger: string;
  success: string;
  onSuccess: string;
  warning: string;
  series2: string;
  inputBg: string;
}

// Colour pairs chosen for at least 4.5:1 contrast (WCAG 2.1 AA).
export const light: Theme = {
  dark: false,
  bg: '#F3F4F7',
  card: '#FFFFFF',
  cardAlt: '#E9ECF1',
  text: '#111418',
  muted: '#4F5866',
  border: '#C9CED6',
  primary: '#1A56C4',
  onPrimary: '#FFFFFF',
  danger: '#B3261E',
  success: '#1B6E2F',
  onSuccess: '#FFFFFF',
  warning: '#8A5300',
  series2: '#B4500A',
  inputBg: '#FFFFFF',
};

export const dark: Theme = {
  dark: true,
  bg: '#0D1015',
  card: '#181C23',
  cardAlt: '#232933',
  text: '#F1F3F6',
  muted: '#AEB6C2',
  border: '#353C47',
  primary: '#7AAAFF',
  onPrimary: '#0D1015',
  danger: '#FF8F86',
  success: '#7BD892',
  onSuccess: '#0D1015',
  warning: '#FFC266',
  series2: '#FFB067',
  inputBg: '#10141A',
};

export const ThemeContext = createContext<Theme>(light);
export const useTheme = () => useContext(ThemeContext);

export function useResolvedTheme(pref: ThemePref): Theme {
  const system = useColorScheme();
  const isDark = pref === 'dark' || (pref === 'system' && system === 'dark');
  return isDark ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
/** Minimum touch target (one-handed use, NFR-2). */
export const TOUCH = 48;
