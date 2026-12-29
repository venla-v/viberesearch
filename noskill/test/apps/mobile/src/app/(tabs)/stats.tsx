import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  bodyweightSeries,
  dateToTs,
  displayWeight,
  durationSeries,
  rangeStart,
  volumeSeries,
  workoutCounts,
  type TimeRange,
} from '@gym/core';
import { BarChart, LineChart } from '../../components/Charts';
import { RangePicker } from '../../components/RangePicker';
import { Body, Button, Card, Chip, Empty, H2, ListItem, Row, Screen, Segmented } from '../../components/ui';
import { useApp, useData } from '../../lib/AppContext';
import { fmtShortDate, fmtWeight, formatNumber } from '../../lib/format';

/** FR-23..FR-27, FR-30: statistics calculated from stored workouts (TR-5). */
export default function Stats() {
  const { t } = useTranslation();
  const { settings } = useApp();
  const unit = settings.units;
  const [range, setRange] = useState<TimeRange>('month');
  const [volumeMetric, setVolumeMetric] = useState<'sets' | 'reps'>('sets');
  const [exerciseFilter, setExerciseFilter] = useState<string | null>(null);
  const { data } = useData(
    async (s) => ({
      now: Date.now(),
      workouts: await s.loadFinishedWorkouts(rangeStart(range, Date.now()) ?? 0),
      bodyweights: await s.listBodyweights(),
      used: await s.listUsedExercises(),
    }),
    [range],
  );

  const stats = useMemo(() => {
    if (!data) return null;
    const now = data.now;
    return {
      counts: workoutCounts(data.workouts, range, now),
      durations: durationSeries(data.workouts, range, now),
      volume: volumeSeries(data.workouts, range, now, exerciseFilter ?? undefined),
      bodyweight: bodyweightSeries(data.bodyweights, range, now).map((p) => ({ t: p.t, value: displayWeight(p.value, unit) })),
    };
  }, [data, range, exerciseFilter, unit]);

  if (!data || !stats) return null;
  const vol = volumeMetric === 'sets' ? stats.volume.sets : stats.volume.reps;
  const latestBw = data.bodyweights[0];

  return (
    <Screen>
      <RangePicker value={range} onChange={setRange} />

      <Card>
        <H2>{t('stats.workouts')}</H2>
        <Body accessibilityRole="summary">{t('stats.workoutsTotal', { count: stats.counts.total })}</Body>
        {stats.counts.total > 0 ? (
          <BarChart data={stats.counts.series} unit="" label={t('stats.workouts')} summary={t('stats.workoutsSummary', { count: stats.counts.total, range: t(`range.${range}`) })} />
        ) : (
          <Empty title={t('stats.noData')} />
        )}
      </Card>

      <Card>
        <H2>{t('stats.duration')}</H2>
        {stats.durations.series.length ? (
          <>
            <Body>{t('stats.avgDuration', { minutes: stats.durations.averageMinutes })}</Body>
            <LineChart
              unit={t('stats.min')}
              series={[{ label: t('stats.duration'), points: stats.durations.series }]}
              summary={t('stats.durationSummary', { count: stats.durations.series.length, minutes: stats.durations.averageMinutes })}
            />
          </>
        ) : (
          <Empty title={t('stats.noData')} />
        )}
      </Card>

      <Card>
        <H2>{t('stats.volume')}</H2>
        <Segmented
          label={t('stats.volume')}
          value={volumeMetric}
          onChange={setVolumeMetric}
          options={[
            { value: 'sets', label: t('stats.sets') },
            { value: 'reps', label: t('stats.reps') },
          ]}
        />
        <Row>
          <Chip label={t('stats.allExercises')} selected={exerciseFilter === null} onPress={() => setExerciseFilter(null)} />
          {data.used.map((e) => (
            <Chip key={e.id} label={e.name} selected={exerciseFilter === e.id} onPress={() => setExerciseFilter(exerciseFilter === e.id ? null : e.id)} />
          ))}
        </Row>
        <Body>{t('stats.volumeTotals', { sets: stats.volume.totalSets, reps: stats.volume.totalReps })}</Body>
        {stats.volume.totalSets > 0 ? (
          <BarChart
            data={vol}
            unit=""
            label={volumeMetric === 'sets' ? t('stats.sets') : t('stats.reps')}
            summary={t('stats.volumeTotals', { sets: stats.volume.totalSets, reps: stats.volume.totalReps })}
          />
        ) : (
          <Empty title={t('stats.noData')} />
        )}
      </Card>

      <Card>
        <H2>{t('stats.bodyweight')}</H2>
        {latestBw ? <Body>{t('stats.latestBodyweight', { weight: fmtWeight(latestBw.weightKg, unit), date: fmtShortDate(dateToTs(latestBw.date)) })}</Body> : null}
        {stats.bodyweight.length ? (
          <LineChart
            unit={unit}
            series={[{ label: t('stats.bodyweight'), points: stats.bodyweight }]}
            summary={t('stats.bodyweightSummary', {
              count: stats.bodyweight.length,
              first: formatNumber(stats.bodyweight[0]!.value, 1),
              last: formatNumber(stats.bodyweight[stats.bodyweight.length - 1]!.value, 1),
              unit,
            })}
          />
        ) : (
          <Empty title={t('stats.noBodyweight')} />
        )}
        <Button title={t('stats.logBodyweight')} variant="secondary" onPress={() => router.push('/bodyweight')} />
      </Card>

      <H2>{t('stats.exerciseProgress')}</H2>
      <Body muted>{t('stats.exerciseProgressHint')}</Body>
      {data.used.length === 0 ? <Empty title={t('stats.noExercises')} /> : null}
      {data.used.map((e) => (
        <ListItem key={e.id} title={e.name} subtitle={t(`muscle.${e.muscleGroup}`)} onPress={() => router.push(`/exercise/${e.id}`)} />
      ))}
    </Screen>
  );
}
