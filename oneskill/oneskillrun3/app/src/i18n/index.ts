import { en, type Strings } from './en';

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type StringKey = Leaves<Strings>;

const languages: Record<string, Strings> = { en };
let current: Strings = en;

export function setLanguage(code: string) {
  current = languages[code] ?? en;
}

/** Look up a string by dotted key and fill {placeholders}. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let v: unknown = current;
  for (const part of key.split('.')) v = (v as Record<string, unknown>)?.[part];
  let s = typeof v === 'string' ? v : key;
  if (vars) for (const [k, val] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(val));
  return s;
}

export function formatDate(t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(t).toLocaleDateString(undefined, opts);
}

export function formatDateTime(t: number) {
  return new Date(t).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(t: number) {
  return new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatAgo(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return en.time.justNow;
  if (min < 60) return current.time.min.replace('{n}', String(min));
  return current.time.h.replace('{n}', String(Math.floor(min / 60)));
}
