import { en, type StringKey } from './en';

const languages: Record<string, Partial<Record<StringKey, string>>> = { en };
let current = 'en';

export function setLanguage(code: string) {
  if (languages[code]) current = code;
}

/** Translate a key, filling {placeholders}. Falls back to English, then to the key. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = languages[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Choose between a singular and a plural key by count. */
export const tn = (n: number, one: StringKey, many: StringKey, vars: Record<string, string | number> = {}) =>
  t(n === 1 ? one : many, { n, ...vars });

export const locale = () => current;

export function formatDate(ts: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Intl.DateTimeFormat(current, opts).format(ts);
}
export const formatTime = (ts: number) => new Intl.DateTimeFormat(current, { hour: '2-digit', minute: '2-digit' }).format(ts);

export type { StringKey };
