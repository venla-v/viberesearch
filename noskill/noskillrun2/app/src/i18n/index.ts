import en from './en';

type Dict = { [k: string]: string | Dict };
const languages: Record<string, Dict> = { en };
let current: Dict = languages.en;

export function setLanguage(lang: string) {
  current = languages[lang] ?? languages.en;
}

/** Look up a string by dotted key, e.g. t('workout.finish'), replacing {placeholders}. */
export function t(keyPath: string, params?: Record<string, string | number>): string {
  let node: string | Dict | undefined = current;
  for (const part of keyPath.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  if (typeof node !== 'string') {
    node = undefined;
    let fallback: string | Dict | undefined = languages.en;
    for (const part of keyPath.split('.')) fallback = typeof fallback === 'object' ? fallback[part] : undefined;
    node = typeof fallback === 'string' ? fallback : keyPath;
  }
  return params ? node.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : node;
}

export function formatDate(t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(t).toLocaleDateString('en-GB', opts);
}

export function formatTime(t: number) {
  return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(t: number) {
  return `${formatDate(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${formatTime(t)}`;
}
