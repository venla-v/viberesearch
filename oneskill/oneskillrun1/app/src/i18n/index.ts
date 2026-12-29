import { getLocales } from 'expo-localization';
import en, { type Strings } from './en';

/**
 * Minimal i18n (NFR-7): all UI text goes through `t('path.to.key', params)`.
 * Add a language by creating e.g. fi.ts with the same shape and adding it here.
 */
const languages: Record<string, Strings> = { en };

function pickLanguage(): Strings {
  try {
    for (const l of getLocales()) {
      const lang = l.languageCode ? languages[l.languageCode] : undefined;
      if (lang) return lang;
    }
  } catch {
    // Fall back to English.
  }
  return en;
}

const strings = pickLanguage();

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = T extends string ? never : { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T];
export type StringKey = Paths<Strings>;

export function t(key: StringKey, params?: Record<string, string | number>): string {
  let node: unknown = strings;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
  let s = typeof node === 'string' ? node : key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' });

export const formatDate = (t: number) => dateFmt.format(new Date(t));
export const formatShortDate = (t: number) => shortDateFmt.format(new Date(t));
export const formatDateTime = (t: number) => dateTimeFmt.format(new Date(t));
export const formatTime = (t: number) => timeFmt.format(new Date(t));
export const formatMonth = (t: number) => monthFmt.format(new Date(t));
