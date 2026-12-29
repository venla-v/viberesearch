import { RANGES } from '../core/stats';
import type { Range } from '../core/stats';
import { t } from '../i18n';
import { Segmented } from './ui';

export function RangeSelector({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return <Segmented label={t('stats.rangeLabel')} value={value} onChange={onChange} options={RANGES.map((r) => ({ value: r, label: t(`stats.range.${r}`) }))} />;
}
