import { useNow } from '@/components/useNow';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BodyweightCard } from '@/components/BodyweightCard';
import { BarChart, ChartCard, TimeChart } from '@/components/charts';
import { ExerciseProgressCharts } from '@/components/ProgressCharts';
import { Chips, Screen, Segmented, Text } from '@/components/ui';
import { finished } from '@/core/history';
import { durationSeries, granularityFor, RANGES, setsAndReps, workoutCounts, type Range } from '@/core/stats';
import { formatDate, t, tn } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

export default function ProgressScreen() {
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const [range, setRange] = useState<Range>('month');
  const [setsFilter, setSetsFilter] = useState<string>('all');
  const workouts = useMemo(() => finished(Object.values(data.workouts)), [data.workouts]);
  const now = useNow(60_000);

  const doneExercises = useMemo(() => {
    const ids = new Map<string, number>();
    for (const w of workouts) for (const e of w.exercises) ids.set(e.exerciseId, (ids.get(e.exerciseId) ?? 0) + 1);
    return [...ids].sort((a, b) => b[1] - a[1]).map(([id]) => ({ id, name: exerciseById(data, id)?.name ?? t('exercise.unknown') }));
  }, [workouts, data]);
  const [progressId, setProgressId] = useState<string | null>(null);
  const chosen = progressId ?? doneExercises[0]?.id ?? null;

  const counts = useMemo(() => workoutCounts(workouts, range, now), [workouts, range, now]);
  const durations = useMemo(() => durationSeries(workouts, range, now), [workouts, range, now]);
  const sr = useMemo(() => setsAndReps(workouts, range, now, setsFilter === 'all' ? null : setsFilter), [workouts, range, now, setsFilter]);

  const g = granularityFor(range);
  const bucketLabel = (ts: number) =>
    g === 'day' ? formatDate(ts, { weekday: 'short' }) : g === 'week' ? formatDate(ts, { day: 'numeric', month: 'short' }) : formatDate(ts, { month: 'short' });
  const bucketLong = (ts: number) =>
    g === 'day' ? formatDate(ts, { weekday: 'short', day: 'numeric', month: 'short' }) : g === 'week' ? `${formatDate(ts, { day: 'numeric', month: 'short' })} →` : formatDate(ts, { month: 'long', year: 'numeric' });

  return (
    <Screen>
      <Segmented
        label={t('progress.range')}
        value={range}
        onChange={setRange}
        options={RANGES.map((r) => ({ value: r, label: t(`progress.range.${r}`) }))}
      />

      <ChartCard
        testID="chart-workouts"
        title={t('progress.workouts')}
        summary={<Text variant="number" style={{ fontSize: 22 }} testID="workouts-total">{tn(counts.total, 'progress.workoutsTotalOne', 'progress.workoutsTotal')}</Text>}
        table={{ columns: [t('common.date'), t('progress.workouts')], rows: counts.buckets.map((b) => [bucketLong(b.start), b.value]) }}
      >
        <BarChart buckets={counts.buckets.map((b) => ({ start: b.start, value: b.value }))} format={(v) => String(Math.round(v))} label={bucketLabel}
          accessibilityLabel={`${t('progress.workouts')}: ${tn(counts.total, 'progress.workoutsTotalOne', 'progress.workoutsTotal')}`} />
      </ChartCard>

      <ChartCard
        testID="chart-durations"
        title={t('progress.durations')}
        table={{ columns: [t('common.date'), t('progress.minutes')], rows: [...durations].reverse().map((p) => [formatDate(p.t), p.value]) }}
      >
        {durations.length ? (
          <TimeChart series={[{ key: 'dur', label: t('progress.minutes'), color: c.series1, points: durations }]} format={(v) => `${Math.round(v)}`}
            accessibilityLabel={`${t('progress.durations')}: ${durations.length} workouts, average ${Math.round(durations.reduce((a, p) => a + p.value, 0) / durations.length)} minutes`} />
        ) : <Text variant="muted">{t('progress.noData')}</Text>}
        {durations.length ? <Text variant="small">{t('progress.minutes')}</Text> : null}
      </ChartCard>

      <ChartCard
        testID="chart-sets-reps"
        title={t('progress.setsReps')}
        summary={<Text variant="label" testID="sets-reps-total">{t('progress.totals', { sets: sr.totalSets, reps: sr.totalReps })}</Text>}
        table={{ columns: [t('common.date'), t('progress.sets'), t('progress.reps')], rows: sr.buckets.map((b) => [bucketLong(b.start), b.value.sets, b.value.reps]) }}
      >
        <Chips
          label={t('progress.exerciseFilter')}
          value={setsFilter}
          onChange={setSetsFilter}
          options={[{ value: 'all', label: t('progress.allExercises') }, ...doneExercises.map((e) => ({ value: e.id, label: e.name }))]}
        />
        <View style={{ gap: space.xs }}>
          <Text variant="label">{t('progress.sets')}</Text>
          <BarChart buckets={sr.buckets.map((b) => ({ start: b.start, value: b.value.sets }))} format={(v) => String(Math.round(v))} label={bucketLabel} height={140}
            accessibilityLabel={`${t('progress.sets')}: ${sr.totalSets}`} />
          <Text variant="label">{t('progress.reps')}</Text>
          <BarChart buckets={sr.buckets.map((b) => ({ start: b.start, value: b.value.reps }))} format={(v) => String(Math.round(v))} label={bucketLabel} height={140}
            accessibilityLabel={`${t('progress.reps')}: ${sr.totalReps}`} color={c.series2} />
        </View>
      </ChartCard>

      <BodyweightCard range={range} />

      <View style={{ gap: space.sm }}>
        <Text variant="heading">{t('progress.weightProgress')}</Text>
        {doneExercises.length ? (
          <Chips label={t('progress.chooseExercise')} value={chosen ?? ''} onChange={setProgressId} options={doneExercises.map((e) => ({ value: e.id, label: e.name }))} />
        ) : <Text variant="muted">{t('progress.noExercises')}</Text>}
      </View>
      {chosen ? (
        <ExerciseProgressCharts exerciseId={chosen} exerciseName={exerciseById(data, chosen)?.name ?? t('exercise.unknown')} range={range} workouts={workouts} />
      ) : null}
    </Screen>
  );
}
