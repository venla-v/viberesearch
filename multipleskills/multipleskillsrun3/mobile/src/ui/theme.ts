import { useColorScheme } from 'react-native';

// Series colors pass the dataviz palette validator in both modes. Contrast-checked against WCAG AA for text on bg/card (NFR-2, NFR-6).
const light = {
  bg: '#f4f5f7', card: '#ffffff', text: '#111418', muted: '#4a5260', border: '#cfd4dc',
  primary: '#1d4ed8', onPrimary: '#ffffff', danger: '#b91c1c', success: '#166534', chip: '#e6e9ee',
  series: ['#1d4ed8', '#c2410c'],
};
const dark: typeof light = {
  bg: '#0b0d10', card: '#171a1f', text: '#f2f4f7', muted: '#a9b1bd', border: '#323944',
  primary: '#8db4ff', onPrimary: '#0b0d10', danger: '#fca5a5', success: '#86efac', chip: '#252b34',
  series: ['#5b8def', '#d9702c'],
};

export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
