import { en, type Strings } from './en';

/** Active strings. Only English ships at launch; pick by locale here when more are added. */
export const s: Strings = en;

/** Replaces {name} placeholders. 'one|other' templates pick a form from params.n. */
export function fmt(template: string, params: Record<string, string | number>): string {
  if (template.includes('|') && typeof params.n === 'number') {
    const [one, other] = template.split('|');
    template = params.n === 1 ? one : other;
  }
  return template.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
}

export function formatDate(t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return new Date(t).toLocaleDateString(undefined, opts);
}

export function formatTime(t: number): string {
  return new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(t: number, now = Date.now()): string {
  const sec = Math.round((now - t) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.round(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)} h ago`;
  return formatDate(t);
}
