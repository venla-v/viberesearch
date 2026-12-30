import { useColorScheme } from 'react-native';

const light = { bg: '#F4F5F2', card: '#FFFFFF', text: '#15171A', muted: '#5A6068', border: '#D5D8DC',
  accent: '#1F5FD1', accentText: '#FFFFFF', danger: '#B3261E', success: '#1B7A3A', field: '#EEF0F2', predict: '#8A4B00' };
const dark = { bg: '#0F1113', card: '#1A1D21', text: '#F1F3F5', muted: '#A7AEB6', border: '#33383E',
  accent: '#7EA8FF', accentText: '#0B1A33', danger: '#FF8A80', success: '#6FD38E', field: '#24282D', predict: '#FFB35C' };
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
