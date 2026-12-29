import { useTranslation } from 'react-i18next';
import { TIME_RANGES, type TimeRange } from '@gym/core';
import { Segmented } from './ui';

/** FR-30: time range for graphs. */
export function RangePicker({ value, onChange }: { value: TimeRange; onChange: (r: TimeRange) => void }) {
  const { t } = useTranslation();
  return <Segmented label={t('range.label')} value={value} onChange={onChange} options={TIME_RANGES.map((r) => ({ value: r, label: t(`range.${r}`) }))} />;
}
