import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useApp } from '@/store/store';
import { dark, light, type Palette } from './colors';

const ThemeContext = createContext<{ c: Palette; scheme: 'light' | 'dark' }>({ c: light, scheme: 'light' });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = useApp((s) => s.data.settings.settings.theme);
  const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  return <ThemeContext.Provider value={{ c: scheme === 'dark' ? dark : light, scheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
export * from './colors';
