import type { MuscleGroup, TimeRange, Period } from '../core/types';
import { en } from './en';

/**
 * All user-facing text lives in a strings table (NFR-7). To add a language,
 * copy en.ts, translate it (the `Strings` type checks completeness) and pick
 * it in `strings` below, e.g. from expo-localization.
 */
export type Strings = typeof en;

export const strings: Strings = en;

export function useStrings(): Strings {
  return strings;
}

export const t = strings;

export function muscleLabel(g: MuscleGroup): string {
  return strings.muscles[g];
}

export function rangeLabel(r: TimeRange): string {
  return strings.ranges[r];
}

export function periodLabel(p: Period): string {
  return strings.periods[p];
}

export function formatDate(t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return new Date(t).toLocaleDateString(strings.locale, opts);
}

export function formatDateTime(t: number): string {
  return new Date(t).toLocaleString(strings.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(t: number): string {
  return new Date(t).toLocaleTimeString(strings.locale, { hour: '2-digit', minute: '2-digit' });
}
