import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { defaultPredictor, DEFAULT_REQUIREMENTS } from '../core/prediction';
import { exerciseProgress, type TimeRange } from '../core/stats';
import type { WeightUnit, WorkoutSession } from '../core/types';
import { formatWeight, kgToUnit } from '../core/units';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { LineChart } from './Charts';
import { Card, Segmented, Txt } from './ui';
import { useNow } from '../hooks';

const toUnitPoints = (pts: { t: number; value: number }[], unit: WeightUnit) => pts.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) }));

/** FR-27: top-set weight and estimated 1RM over time. */
export function WeightProgressCard({
  workouts,
  exerciseId,
  exerciseName,
  range,
  unit,
}: {
  workouts: WorkoutSession[];
  exerciseId: string;
  exerciseName: string;
  range: TimeRange;
  unit: WeightUnit;
}) {
  const now = useNow();
  const pts = useMemo(() => exerciseProgress(workouts, exerciseId, range, now), [workouts, exerciseId, range, now]);
  const last = pts[pts.length - 1];
  const fmt = (v: number) => formatWeight(v, 'kg', false); // values are already in the display unit
  const summary = last
    ? `${t('stats.progress')}, ${exerciseName}: ${pts.length} sessions. Latest ${t('stats.topSet')} ${formatWeight(last.topSetKg, unit)}, ${t('stats.e1rm')} ${formatWeight(last.e1rmKg, unit)}.`
    : t('common.noData');
  return (
    <Card>
      <Txt variant="h3">
        {t('stats.progress')} ({unit})
      </Txt>
      {last ? (
        <Txt variant="muted" style={{ marginBottom: 6 }}>
          {t('stats.topSet')}: {formatWeight(last.topSetKg, unit)} × {last.topSetReps} · {t('stats.e1rm')}: {formatWeight(last.e1rmKg, unit)}
        </Txt>
      ) : null}
      <LineChart
        summary={summary}
        formatValue={fmt}
        series={[
          { label: t('stats.e1rm'), colorIndex: 0, marker: 'circle', points: toUnitPoints(pts.map((p) => ({ t: p.t, value: p.e1rmKg })), unit) },
          { label: t('stats.topSet'), colorIndex: 1, marker: 'square', points: toUnitPoints(pts.map((p) => ({ t: p.t, value: p.topSetKg })), unit) },
        ]}
      />
    </Card>
  );
}

const HORIZONS = ['4', '8', '12'] as const;

/** FR-28, FR-29: projection of future progress, clearly marked as an estimate. */
export function PredictionCard({
  workouts,
  exerciseId,
  exerciseName,
  unit,
}: {
  workouts: WorkoutSession[];
  exerciseId: string;
  exerciseName: string;
  unit: WeightUnit;
}) {
  const th = useTheme();
  const [weeks, setWeeks] = useState<(typeof HORIZONS)[number]>('8');
  const now = useNow();
  const all = useMemo(() => exerciseProgress(workouts, exerciseId, 'all', now), [workouts, exerciseId, now]);
  const result = useMemo(() => defaultPredictor.predict(all, now, Number(weeks) * 7), [all, now, weeks]);
  const req = DEFAULT_REQUIREMENTS;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <Txt variant="h3">{t('stats.prediction')}</Txt>
        <View style={{ borderWidth: 1.5, borderColor: th.text, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
          <Text style={{ color: th.text, fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{t('stats.estimateBadge')}</Text>
        </View>
      </View>
      {!result.ok ? (
        <Txt variant="muted">
          {t('stats.predictionNeed', { sessions: req.minSessions, days: req.minSpanDays, have: result.sessionsUsed })}
        </Txt>
      ) : (
        <>
          <Segmented
            label={t('stats.horizon')}
            value={weeks}
            onChange={setWeeks}
            options={HORIZONS.map((h) => ({ value: h, label: t('stats.weeks', { n: h }) }))}
          />
          <Txt style={{ fontWeight: '700', marginBottom: 6 }}>
            {t('stats.predictionIn', {
              weeks,
              e1rm: formatWeight(result.e1rm.valueAtHorizon, unit),
              top: formatWeight(result.topSet.valueAtHorizon, unit),
            })}
          </Txt>
          <LineChart
            summary={`${t('stats.prediction')} ${exerciseName}. ${t('stats.predictionIn', {
              weeks,
              e1rm: formatWeight(result.e1rm.valueAtHorizon, unit),
              top: formatWeight(result.topSet.valueAtHorizon, unit),
            })}. ${t('stats.estimateBadge')}.`}
            formatValue={(v) => formatWeight(v, 'kg', false)}
            xMax={now + Number(weeks) * 7 * 86400000}
            annotation={{ fromT: now, label: t('stats.estimateBadge') }}
            series={[
              {
                label: t('stats.e1rm'),
                colorIndex: 0,
                marker: 'circle',
                points: toUnitPoints(all.filter((p) => p.t >= now - req.windowDays * 86400000).map((p) => ({ t: p.t, value: p.e1rmKg })), unit),
              },
              {
                label: t('stats.topSet'),
                colorIndex: 1,
                marker: 'square',
                points: toUnitPoints(all.filter((p) => p.t >= now - req.windowDays * 86400000).map((p) => ({ t: p.t, value: p.topSetKg })), unit),
              },
              { label: `${t('stats.e1rm')} – ${t('stats.projected')}`, colorIndex: 0, dashed: true, marker: 'none', points: toUnitPoints(result.e1rm.projected, unit) },
              { label: `${t('stats.topSet')} – ${t('stats.projected')}`, colorIndex: 1, dashed: true, marker: 'none', points: toUnitPoints(result.topSet.projected, unit) },
            ]}
          />
          <Txt variant="small" style={{ marginTop: 6 }}>
            {t('stats.predictionNote', { n: result.sessionsUsed })}
          </Txt>
        </>
      )}
    </Card>
  );
}
