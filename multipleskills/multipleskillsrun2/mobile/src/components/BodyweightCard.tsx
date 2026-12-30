import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { bodyweightSeries, toDateKey, type Range } from '@/core/stats';
import { formatNumber, kgToUnit, parseDecimal, unitToKg } from '@/core/units';
import { formatDate, t } from '@/i18n';
import { useApp } from '@/store/store';
import { space, useTheme } from '@/theme';
import { ChartCard, TimeChart } from './charts';
import { Button, confirm, Field, IconButton, Row, Text } from './ui';

/** FR-26: log bodyweight with a date and see it over time. */
export function BodyweightCard({ range }: { range: Range }) {
  const { c } = useTheme();
  const entries = useApp((s) => s.data.bodyweights);
  const unit = useApp((s) => s.data.settings.settings.unit);
  const log = useApp((s) => s.logBodyweight);
  const remove = useApp((s) => s.deleteBodyweight);
  const [date, setDate] = useState(toDateKey(Date.now()));
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = useMemo(() => Object.values(entries).sort((a, b) => b.date.localeCompare(a.date)), [entries]);
  const series = useMemo(() => bodyweightSeries(list, range, Date.now()), [list, range]);
  const fmt = (kg: number) => formatNumber(kgToUnit(kg, unit), 1);

  function submit() {
    const v = parseDecimal(value);
    const kg = v == null ? null : unitToKg(v, unit);
    if (kg == null || kg < 20 || kg > 400) return setError(t('progress.bodyweightInvalid'));
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(date).getTime()) && date <= toDateKey(Date.now());
    if (!valid) return setError(t('progress.bodyweightDateInvalid'));
    log(date, kg);
    setValue('');
    setError(null);
  }

  return (
    <ChartCard
      testID="chart-bodyweight"
      title={t('progress.bodyweight')}
      table={{ columns: [t('common.date'), unit], rows: [...series].reverse().map((p) => [formatDate(p.t), fmt(p.value)]) }}
    >
      {series.length ? (
        <TimeChart
          series={[{ key: 'bw', label: t('progress.bodyweight'), color: c.series1, points: series }]}
          format={fmt}
          accessibilityLabel={`${t('progress.bodyweight')}: ${series.length} entries, latest ${fmt(series[series.length - 1].value)} ${unit}`}
        />
      ) : <Text variant="muted">{t('progress.noData')}</Text>}
      <View style={{ gap: space.sm }}>
        <Text variant="label">{t('progress.logBodyweight')}</Text>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field label={t('common.date')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" maxLength={10} testID="bw-date" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t('progress.bodyweightValue', { unit })} value={value} onChangeText={setValue} keyboardType="decimal-pad" inputMode="decimal" testID="bw-value" onSubmitEditing={submit} />
          </View>
        </Row>
        {error ? <Text role="alert" variant="small" style={{ color: c.danger }}>{error}</Text> : null}
        <Button kind="primary" icon="add" title={t('progress.logBodyweight')} onPress={submit} testID="bw-save" />
      </View>
      {list.length ? (
        <View>
          <Text variant="label">{t('progress.bodyweightEntries')}</Text>
          {list.slice(0, 5).map((e) => (
            <Row key={e.id} style={{ minHeight: 44 }}>
              <Text style={{ flex: 1 }}>{formatDate(new Date(e.date + 'T12:00').getTime())}</Text>
              <Text variant="number">{fmt(e.weightKg)} {unit}</Text>
              <IconButton
                icon="trash"
                color={c.danger}
                label={`${t('common.delete')}: ${e.date}`}
                size={40}
                onPress={async () => {
                  if (await confirm(t('progress.deleteBodyweightTitle'), t('progress.deleteBodyweightBody', { date: e.date }))) remove(e.id);
                }}
              />
            </Row>
          ))}
        </View>
      ) : null}
    </ChartCard>
  );
}
