import { en, type Dictionary } from './en';

// Registered languages. Add new dictionaries here.
const dictionaries: Record<string, Dictionary> = { en };
let current: Dictionary = en;
export let locale = 'en';

export function setLocale(code: string): void {
  const d = dictionaries[code];
  if (d) {
    current = d;
    locale = code;
  }
}

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = T extends string ? never : { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T];
export type TKey = Paths<Dictionary>;

function lookup(path: string): string | undefined {
  let node: unknown = current;
  for (const part of path.split('.')) {
    if (node && typeof node === 'object') node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

/** Translate a key, interpolating {{param}} placeholders. */
export function t(key: TKey, params?: Record<string, string | number>): string {
  const template = lookup(key) ?? key;
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name] ?? ''));
}

/** Translate a dynamic key (e.g. built from data); falls back to the given text. */
export function tDynamic(key: string, fallback: string): string {
  return lookup(key) ?? fallback;
}

export function formatDate(
  t: number,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  try {
    return new Intl.DateTimeFormat(locale, opts).format(new Date(t));
  } catch {
    return new Date(t).toDateString();
  }
}

export function formatDateTime(t: number): string {
  return formatDate(t, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelative(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'less than a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} days`;
}
