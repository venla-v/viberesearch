import { displayWeight, type WeightUnit } from '@gym/core';
import { getLocales } from 'expo-localization';
import i18n from '../i18n';

// Numbers and dates follow the device region even when the UI language is English.
const locale = getLocales()[0]?.languageTag ?? 'en';

export function fmtWeight(kg: number, unit: WeightUnit): string {
  return `${formatNumber(displayWeight(kg, unit))} ${unit}`;
}

export function formatNumber(n: number, maxDecimals = 2): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxDecimals }).format(n);
}

export function fmtDate(ts: number): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
}

export function fmtShortDate(ts: number): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(ts));
}

export function fmtTime(ts: number): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

export function fmtDuration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? i18n.t('duration.hm', { h, m }) : i18n.t('duration.m', { m });
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtSets(sets: { reps: number; weightKg: number }[], unit: WeightUnit): string {
  return sets.map((s) => `${formatNumber(displayWeight(s.weightKg, unit))} × ${s.reps}`).join(', ');
}
