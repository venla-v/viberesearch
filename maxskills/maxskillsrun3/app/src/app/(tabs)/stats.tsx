import { useMemo, useState } from 'react';

import { Chart } from '@/chart';
import { notify } from '@/confirm';
import { useTheme } from '@/constants/theme';
import { finished } from '@/core/history';
import { durationSeries, inRange, RANGES, totals, volumeSeries, workoutsPerPeriod, type Period, type Range } from '@/core/stats';
import { fromDisplay, toDisplay } from '@/core/units';
import { t } from '@/i18n';
import { NumberField } from '@/number-field';
import { ProgressChart } from '@/progress-chart';
import { exerciseName, useStore } from '@/store';
import { useUnit } from '@/units';
import { Button, Card, Chip, IconButton, Input, Row, Screen, Segmented, T } from '@/ui';

const PERIODS: Period[] = ['week', 'month', 'year'];
const PERIOD_COUNT: Record<Period, number> = { week: 8, month: 6, year: 3 };
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Stats() {
  const c = useTheme();
  const unit = useUnit();
  const sessions = useStore((s) => s.sessions);
  const bodyweight = useStore((s) => s.bodyweight);
  const [range, setRange] = useState<Range>('month');
  const [period, setPeriod] = useState<Period>('week');
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [bwDate, setBwDate] = useState(today());
  const [bw, setBw] = useState<number | undefined>();

  const done = finished(sessions);
  const doneIds = useMemo(() => [...new Set(done.flatMap((s) => s.exercises.map((e) => e.exerciseId)))], [done]);
  const counts = workoutsPerPeriod(sessions, period, PERIOD_COUNT[period]);
  const volume = inRange(volumeSeries(sessions, exerciseId ?? undefined), range);
  const sum = totals(volume);
  const bwPoints = inRange(bodyweight.filter((b) => !b.deleted).map((b) => ({ id: b.id, t: new Date(b.date + 'T12:00:00').getTime(), v: b.weight })).sort((a, b) => a.t - b.t), range);
  const periodLabel = (ms: number) => period === 'year' ? String(new Date(ms).getFullYear()) : period === 'month' ? new Date(ms).toLocaleDateString([], { month: 'short' }) : new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });

  const logBw = () => {
    if (!bw || !/^\d{4}-\d{2}-\d{2}$/.test(bwDate) || Number.isNaN(new Date(bwDate).getTime())) return notify(t('Enter a weight and a date like 2026-03-14.'));
    useStore.getState().logBodyweight(bwDate, fromDisplay(bw, unit));
    setBw(undefined);
  };

  return (
    <Screen>
      <T kind="label">{t('Time range for graphs')}</T>
      <Segmented label={t('Time range for graphs')} options={RANGES} value={range} onChange={setRange} />

      <Card>
        <T kind="heading">{t('Workouts')}</T>
        <Segmented label={t('Count workouts per')} options={PERIODS} value={period} onChange={setPeriod} />
        <T kind="big">{counts[counts.length - 1].v}</T>
        <T kind="secondary">{t('workouts this {period}', { period: t(period) })}</T>
        <Chart title={t('Workouts per {period}', { period: t(period) })} kind="bar" series={[{ label: t('Workouts'), color: c.series1, points: counts }]} format={(v) => String(Math.round(v))} dateLabel={periodLabel} height={160} />
      </Card>

      <Card>
        <T kind="heading">{t('Workout duration')}</T>
        <Chart title={t('Workout duration')} series={[{ label: t('Minutes'), color: c.series1, points: inRange(durationSeries(sessions), range) }]} format={(v) => `${Math.round(v)} min`} zeroBased />
      </Card>

      <Card>
        <T kind="heading">{t('Sets and reps')}</T>
        <Row>
          <Chip label={t('All exercises')} selected={!exerciseId} onPress={() => setExerciseId(null)} />
          {doneIds.map((id) => <Chip key={id} label={exerciseName(id)} selected={exerciseId === id} onPress={() => setExerciseId(id)} />)}
        </Row>
        <T>{t('{sets} sets · {reps} reps in this range', { sets: sum.sets, reps: sum.reps })}</T>
        <T kind="label">{t('Sets per workout')}</T>
        <Chart title={t('Sets per workout')} series={[{ label: t('Sets'), color: c.series1, points: volume.map((p) => ({ t: p.t, v: p.sets })) }]} format={(v) => String(Math.round(v))} zeroBased height={150} />
        <T kind="label">{t('Reps per workout')}</T>
        <Chart title={t('Reps per workout')} series={[{ label: t('Reps'), color: c.series1, points: volume.map((p) => ({ t: p.t, v: p.reps })) }]} format={(v) => String(Math.round(v))} zeroBased height={150} />
      </Card>

      {exerciseId ? (
        <ProgressChart sessions={sessions} exerciseId={exerciseId} range={range} />
      ) : (
        <Card>
          <T kind="heading">{t('Weight progress and prediction')}</T>
          <T kind="secondary">{doneIds.length ? t('Choose an exercise above to see its weight progress and prediction.') : t('Finish a workout to see progress here.')}</T>
        </Card>
      )}

      <Card>
        <T kind="heading">{t('Bodyweight')}</T>
        <Row style={{ flexWrap: 'nowrap' }}>
          <NumberField label={t('Bodyweight in {unit}', { unit })} value={bw} onChange={setBw} placeholder={unit} style={{ flex: 1 }} />
          <Input value={bwDate} onChangeText={setBwDate} accessibilityLabel={t('Date (YYYY-MM-DD)')} style={{ flex: 1.4 }} />
          <Button small kind="primary" title={t('Log')} onPress={logBw} accessibilityLabel={t('Log bodyweight')} />
        </Row>
        <Chart title={t('Bodyweight')} series={[{ label: t('Bodyweight'), color: c.series1, points: bwPoints.map((p) => ({ t: p.t, v: toDisplay(p.v, unit) })) }]} format={(v) => `${Math.round(v * 10) / 10} ${unit}`} />
        {bwPoints.slice(-5).reverse().map((p) => (
          <Row key={p.id} style={{ justifyContent: 'space-between' }}>
            <T>{new Date(p.t).toLocaleDateString()} · {toDisplay(p.v, unit)} {unit}</T>
            <IconButton glyph="✕" label={t('Delete bodyweight entry {date}', { date: new Date(p.t).toLocaleDateString() })} onPress={() => useStore.getState().deleteBodyweight(p.id)} />
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
