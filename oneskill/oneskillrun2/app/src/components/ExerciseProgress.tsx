import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Banner, Card, T } from './ui';
import { LineChart } from './charts';
import { exerciseProgress, type TimeRange } from '@/core/stats';
import { DEFAULT_HORIZON_DAYS, MIN_SESSIONS, MIN_SPAN_DAYS, predictExercise, type Prediction } from '@/core/prediction';
import { formatWeight } from '@/core/units';
import type { ID, WeightUnit, WorkoutSession } from '@/core/types';
import { fmt, s } from '@/i18n';
import { useTheme } from '@/theme';

/** FR-27 (progress as top set + e1RM) and FR-28/29 (prediction, clearly marked as estimate). */
export function ExerciseProgress({
  sessions,
  exerciseId,
  range,
  unit,
}: {
  sessions: Record<ID, WorkoutSession>;
  exerciseId: ID;
  range: TimeRange;
  unit: WeightUnit;
}) {
  const t = useTheme();
  const [now] = useState(() => Date.now());
  const progress = useMemo(() => exerciseProgress(sessions, exerciseId, range, now), [sessions, exerciseId, range, now]);
  const prediction = useMemo(() => predictExercise(sessions, exerciseId), [sessions, exerciseId]);
  const fw = (v: number) => formatWeight(v, unit);
  const weeks = Math.round(DEFAULT_HORIZON_DAYS / 7);

  const last = progress[progress.length - 1];
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <T kind="heading">{s.exercise.progress}</T>
        {progress.length === 0 ? (
          <T kind="muted">{s.stats.noData}</T>
        ) : (
          <LineChart
            format={fw}
            summary={`${s.exercise.progress}: ${progress.length} sessions. Latest ${s.exercise.topSet} ${fw(last.topSetKg)}, ${s.exercise.e1rm} ${fw(last.e1rmKg)}.`}
            series={[
              { key: 'top', label: s.exercise.topSet, color: t.series1, points: progress.map((p) => ({ t: p.t, value: p.topSetKg })) },
              { key: 'e1rm', label: s.exercise.e1rm, color: t.series2, points: progress.map((p) => ({ t: p.t, value: p.e1rmKg })) },
            ]}
          />
        )}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T kind="heading">{s.exercise.prediction}</T>
          <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: t.warningBg }}>
            <T kind="small" style={{ color: t.text, fontWeight: '700' }}>
              {s.exercise.predictionEstimate}
            </T>
          </View>
        </View>
        {prediction.eligibility.ok && prediction.topSet && prediction.e1rm ? (
          <>
            <T kind="small">{fmt(s.exercise.predictionNote, { weeks })}</T>
            <PredictionChart label={s.exercise.e1rm} color={t.series2} history={prediction.history.map((h) => ({ t: h.t, value: h.e1rmKg }))} pred={prediction.e1rm} unit={unit} weeks={weeks} />
            <PredictionChart label={s.exercise.topSet} color={t.series1} history={prediction.history.map((h) => ({ t: h.t, value: h.topSetKg }))} pred={prediction.topSet} unit={unit} weeks={weeks} />
          </>
        ) : (
          <Banner
            text={fmt(s.exercise.predictionNeedMore, {
              sessions: MIN_SESSIONS,
              days: MIN_SPAN_DAYS,
              have: prediction.eligibility.sessions,
              span: Math.floor(prediction.eligibility.spanDays),
            })}
          />
        )}
      </Card>
    </View>
  );
}

function PredictionChart({
  label,
  color,
  history,
  pred,
  unit,
  weeks,
}: {
  label: string;
  color: string;
  history: { t: number; value: number }[];
  pred: Prediction;
  unit: WeightUnit;
  weeks: number;
}) {
  const fw = (v: number) => formatWeight(v, unit);
  const end = pred.points[pred.points.length - 1];
  const sign = pred.slopePerWeekKg >= 0 ? '+' : '−';
  const slope = `${sign}${formatWeight(Math.abs(pred.slopePerWeekKg), unit)}`;
  const summary = fmt(s.exercise.predictionSummary, { slope, weeks, value: fw(end.value) });
  // Show recent history (fit window) followed by the projection.
  const recent = history.filter((h) => h.t >= pred.points[0].t - 120 * 86400000);
  return (
    <View style={{ gap: 4 }}>
      <T style={{ fontWeight: '700' }}>{label}</T>
      <T kind="small">{summary}</T>
      <LineChart
        height={180}
        format={fw}
        summary={`${s.exercise.prediction} (${s.exercise.predictionEstimate}) ${label}. ${summary}`}
        series={[
          { key: 'hist', label, color, points: recent },
          {
            key: 'pred',
            label: `${label} – ${s.exercise.predictionEstimate.toLowerCase()}`,
            color,
            dashed: true,
            points: pred.points.map((p) => ({ t: p.t, value: p.value })),
            band: pred.points.map((p) => ({ t: p.t, low: p.low, high: p.high })),
          },
        ]}
      />
    </View>
  );
}
