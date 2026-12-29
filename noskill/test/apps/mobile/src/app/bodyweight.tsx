import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { bodyweightSeries, dateToTs, displayWeight, parseNumberInput, tsToDate, unitToKg, type TimeRange } from '@gym/core';
import { LineChart } from '../components/Charts';
import { RangePicker } from '../components/RangePicker';
import { Body, Button, Card, Empty, Field, H2, ListItem, Screen } from '../components/ui';
import { useApp, useData } from '../lib/AppContext';
import { fmtDate, fmtWeight } from '../lib/format';

/** FR-26: log bodyweight with a date and see it over time. */
export default function Bodyweight() {
  const { t } = useTranslation();
  const { mutate, settings } = useApp();
  const unit = settings.units;
  const { data } = useData(async (s) => ({ entries: await s.listBodyweights(), now: Date.now() }));
  const [date, setDate] = useState(() => tsToDate(Date.now()));
  const [weight, setWeight] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<TimeRange>('6months');

  async function save() {
    const w = parseNumberInput(weight);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(dateToTs(date))) return setError(t('bodyweight.invalidDate'));
    if (w === null || w <= 0) return setError(t('bodyweight.invalidWeight'));
    setError(null);
    await mutate((s) => s.logBodyweight(date, unitToKg(w, unit)));
    setWeight('');
  }

  const series = bodyweightSeries(data?.entries ?? [], range, data?.now ?? 0).map((p) => ({ t: p.t, value: displayWeight(p.value, unit) }));

  return (
    <Screen>
      <Card>
        <H2>{t('bodyweight.log')}</H2>
        <Field label={t('bodyweight.date')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCorrect={false} />
        <Field label={t('bodyweight.weight', { unit })} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" error={error} />
        <Body muted>{t('bodyweight.sameDayReplaces')}</Body>
        <Button large title={t('common.save')} onPress={save} />
      </Card>
      <RangePicker value={range} onChange={setRange} />
      {series.length ? (
        <LineChart unit={unit} series={[{ label: t('stats.bodyweight'), points: series }]} summary={t('bodyweight.summary', { count: series.length })} />
      ) : (
        <Empty title={t('stats.noBodyweight')} />
      )}
      <H2>{t('bodyweight.entries')}</H2>
      {data?.entries.map((b) => (
        <ListItem
          key={b.id}
          title={fmtWeight(b.weightKg, unit)}
          subtitle={fmtDate(dateToTs(b.date))}
          right={
            <Button
              title={t('common.delete')}
              variant="ghost"
              accessibilityLabel={t('common.deleteNamed', { name: `${fmtWeight(b.weightKg, unit)}, ${b.date}` })}
              onPress={() =>
                Alert.alert(t('bodyweight.deleteTitle'), undefined, [
                  { text: t('common.cancel'), style: 'cancel' },
                  { text: t('common.delete'), style: 'destructive', onPress: () => mutate((s) => s.deleteBodyweight(b.id)) },
                ])
              }
            />
          }
        />
      ))}
    </Screen>
  );
}
