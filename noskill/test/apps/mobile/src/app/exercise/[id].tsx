import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  displayWeight,
  exerciseSessions,
  inRange,
  personalBests,
  predictExercise,
  PREDICTION_MIN_SESSIONS,
  PREDICTION_MIN_SPAN_DAYS,
  volumeSeries,
  type PredictionResult,
  type SeriesPoint,
  type TimeRange,
  type WeightUnit,
} from '@gym/core';
import { BarChart, LineChart } from '../../components/Charts';
import { RangePicker } from '../../components/RangePicker';
import { Body, Card, Empty, H2, ListItem, Screen, Segmented } from '../../components/ui';
import { useApp, useData } from '../../lib/AppContext';
import { fmtDate, fmtSets, fmtWeight, formatNumber } from '../../lib/format';

const conv = (pts: SeriesPoint[], unit: WeightUnit) => pts.map((p) => ({ t: p.t, value: displayWeight(p.value, unit) }));

/** FR-22 history, FR-25 per-exercise volume, FR-27 progress, FR-28/29 prediction for one exercise. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { settings } = useApp();
  const unit = settings.units;
  const [range, setRange] = useState<TimeRange>('6months');
  const [metric, setMetric] = useState<'e1rm' | 'topSet'>('e1rm');
  const { data } = useData(
    async (s) => ({
      now: Date.now(),
      exercise: await s.getExercise(id),
      history: await s.getExerciseHistory(id),
      workouts: await s.loadFinishedWorkouts(),
    }),
    [id],
  );

  const computed = useMemo(() => {
    if (!data) return null;
    const now = data.now;
    const sessions = exerciseSessions(data.workouts, id);
    const inR = sessions.filter((p) => inRange(p.t, range, now));
    return {
      sessions,
      topSet: inR.map((p) => ({ t: p.t, value: p.topSetKg })),
      e1rm: inR.filter((p) => p.e1rmKg !== null).map((p) => ({ t: p.t, value: p.e1rmKg as number })),
      prediction: predictExercise(sessions, now),
      volume: volumeSeries(data.workouts, range, now, id),
      bests: personalBests(data.history.flatMap((h) => h.sets.filter((s) => s.completed))),
    };
  }, [data, id, range]);

  if (!data || !computed) return null;
  if (!data.exercise) return <Screen><Empty title={t('exercise.notFound')} /></Screen>;

  const progress = metric === 'e1rm' ? computed.e1rm : computed.topSet;
  const prediction: PredictionResult | null = metric === 'e1rm' ? computed.prediction.e1rm : computed.prediction.topSet;
  const metricLabel = metric === 'e1rm' ? t('exercise.e1rm') : t('exercise.topSet');

  return (
    <Screen>
      <Stack.Screen options={{ title: data.exercise.name }} />
      <RangePicker value={range} onChange={setRange} />
      <Segmented
        label={t('exercise.metric')}
        value={metric}
        onChange={setMetric}
        options={[
          { value: 'e1rm', label: t('exercise.e1rm') },
          { value: 'topSet', label: t('exercise.topSet') },
        ]}
      />

      <Card>
        <H2>{t('exercise.progress')}</H2>
        {computed.bests.maxWeightKg > 0 ? (
          <Body>
            {t('exercise.bests', { weight: fmtWeight(computed.bests.maxWeightKg, unit), e1rm: fmtWeight(computed.bests.maxE1rmKg, unit), reps: computed.bests.maxReps })}
          </Body>
        ) : null}
        {progress.length ? (
          <LineChart
            unit={unit}
            series={[{ label: metricLabel, points: conv(progress, unit) }]}
            summary={t('exercise.progressSummary', {
              metric: metricLabel,
              count: progress.length,
              first: formatNumber(displayWeight(progress[0]!.value, unit), 1),
              last: formatNumber(displayWeight(progress[progress.length - 1]!.value, unit), 1),
              unit,
            })}
          />
        ) : (
          <Empty title={t('stats.noData')} />
        )}
        <Body muted>{t('exercise.e1rmExplain')}</Body>
      </Card>

      <Card>
        <H2>{t('exercise.prediction')}</H2>
        <Body style={{ fontWeight: '700' }}>⚠️ {t('exercise.estimateWarning')}</Body>
        {prediction ? (
          <>
            <Body>
              {t('exercise.predictionText', {
                metric: metricLabel,
                change: formatNumber(displayWeight(Math.abs(prediction.changePerWeekKg), unit), 1),
                direction: prediction.changePerWeekKg >= 0 ? t('exercise.up') : t('exercise.down'),
                unit,
                value: fmtWeight(prediction.projected[prediction.projected.length - 1]!.value, unit),
                weeks: prediction.projected.length - 1,
                sessions: prediction.sessions,
              })}
            </Body>
            <LineChart
              unit={unit}
              series={[
                { label: t('exercise.actual', { metric: metricLabel }), points: conv(metric === 'e1rm' ? computed.sessions.filter((s) => s.e1rmKg !== null).map((s) => ({ t: s.t, value: s.e1rmKg! })) : computed.sessions.map((s) => ({ t: s.t, value: s.topSetKg })), unit).slice(-30) },
                {
                  label: t('exercise.predicted'),
                  points: conv(prediction.projected, unit),
                  dashed: true,
                  band: { lower: conv(prediction.lower, unit), upper: conv(prediction.upper, unit) },
                },
              ]}
              summary={t('exercise.predictionSummary', { metric: metricLabel, value: fmtWeight(prediction.projected[prediction.projected.length - 1]!.value, unit), weeks: prediction.projected.length - 1 })}
            />
            <Body muted>{t('exercise.methodExplain')}</Body>
          </>
        ) : (
          <Body muted>
            {t('exercise.notEnoughData', {
              sessions: PREDICTION_MIN_SESSIONS,
              days: PREDICTION_MIN_SPAN_DAYS,
              have: computed.prediction.insufficient?.sessions ?? 0,
            })}
          </Body>
        )}
      </Card>

      <Card>
        <H2>{t('exercise.volume')}</H2>
        <Body>{t('stats.volumeTotals', { sets: computed.volume.totalSets, reps: computed.volume.totalReps })}</Body>
        {computed.volume.totalSets > 0 ? (
          <BarChart data={computed.volume.sets} unit="" label={t('stats.sets')} summary={t('stats.volumeTotals', { sets: computed.volume.totalSets, reps: computed.volume.totalReps })} />
        ) : null}
      </Card>

      <H2>{t('exercise.history')}</H2>
      {data.history.length === 0 ? <Empty title={t('exercise.noHistory')} /> : null}
      {data.history.map((h) => (
        <ListItem
          key={h.workout.id}
          title={fmtDate(h.workout.startedAt)}
          subtitle={[fmtSets(h.sets, unit), h.notes].filter(Boolean).join('\n')}
          onPress={() => router.push(`/workout/${h.workout.id}`)}
        />
      ))}
    </Screen>
  );
}
