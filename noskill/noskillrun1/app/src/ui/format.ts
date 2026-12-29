import type { Period, TimeRange } from '../core/types';
import { formatDate } from '../i18n';

export const RANGES: TimeRange[] = ['week', 'month', '6months', 'year', 'all'];
export const PERIODS: Period[] = ['week', 'month', 'year'];

export function bucketLabel(t: number, period: Period): string {
  if (period === 'year') return String(new Date(t).getFullYear());
  if (period === 'month') return formatDate(t, { month: 'short' });
  return formatDate(t, { day: 'numeric', month: 'numeric' });
}
