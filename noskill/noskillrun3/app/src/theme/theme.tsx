import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { ThemePreference } from '../core/types';

// Colour palettes chosen for WCAG 2.1 AA contrast (text ≥ 4.5:1 against
// background/surface) in both light and dark mode (NFR-2, NFR-4, NFR-6).
export interface Palette {
  dark: boolean;
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  success: string;
  onSuccess: string;
  successSoft: string;
  danger: string;
  onDanger: string;
  warningSoft: string;
  chart: [string, string, string];
}

const light: Palette = {
  dark: false,
  background: '#F4F5F8',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEEF3',
  border: '#C9CED8',
  text: '#11151C',
  textMuted: '#4A5263',
  primary: '#1F4FD8',
  onPrimary: '#FFFFFF',
  primarySoft: '#E2E9FD',
  success: '#17803D',
  onSuccess: '#FFFFFF',
  successSoft: '#DDF3E4',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  warningSoft: '#FFF2D6',
  chart: ['#1F4FD8', '#C2410C', '#6B7280'],
};

const dark: Palette = {
  dark: true,
  background: '#0E1116',
  surface: '#181C24',
  surfaceAlt: '#232936',
  border: '#3A4252',
  text: '#F2F4F8',
  textMuted: '#AEB6C5',
  primary: '#7EA2FF',
  onPrimary: '#0B1530',
  primarySoft: '#1E2A4A',
  success: '#4ADE80',
  onSuccess: '#05250F',
  successSoft: '#143222',
  danger: '#FF8A80',
  onDanger: '#2D0603',
  warningSoft: '#3A2E12',
  chart: ['#7EA2FF', '#FDBA74', '#AEB6C5'],
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 8, md: 12, lg: 16 };
/** Minimum touch target (NFR-2): 48 dp, above the 44 pt iOS guideline. */
export const TOUCH = 48;

const ThemeContext = createContext<Palette>(light);

export function ThemeProvider({ preference, children }: { preference: ThemePreference; children: ReactNode }) {
  const system = useColorScheme();
  const palette = useMemo(() => {
    const mode = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
    return mode === 'dark' ? dark : light;
  }, [preference, system]);
  return <ThemeContext.Provider value={palette}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Palette {
  return useContext(ThemeContext);
}
