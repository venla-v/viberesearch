import { useColorScheme } from '@/hooks/use-color-scheme';

// Neutral surfaces, one strong action colour. Text pairs meet WCAG AA contrast (NFR-2, NFR-6).
export const Colors = {
  light: {
    text: '#14161a',
    textSecondary: '#555b65',
    background: '#ffffff',
    surface: '#f1f2f4',
    border: '#cfd3d9',
    accent: '#1a63c7',
    onAccent: '#ffffff',
    done: '#16753a',
    danger: '#b42318',
    series1: '#257de0',
    series2: '#c4541a',
    grid: '#e3e5e8',
  },
  dark: {
    text: '#f1f2f4',
    textSecondary: '#a9afb9',
    background: '#0f1114',
    surface: '#1c1f24',
    border: '#3a3f47',
    accent: '#6aa9ff',
    onAccent: '#08111f',
    done: '#4cc472',
    danger: '#ff7b72',
    series1: '#338ced',
    series2: '#e76624',
    grid: '#2a2e34',
  },
} as const;

export type Theme = { [K in keyof typeof Colors.light]: string };

export function useTheme(): Theme {
  return Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

export const Spacing = { one: 4, two: 8, three: 12, four: 16, five: 24, six: 32 } as const;
export const MaxContentWidth = 720;
export const TouchTarget = 48;
