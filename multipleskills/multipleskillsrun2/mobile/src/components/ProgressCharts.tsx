import { useNow } from './useNow';
import { useMemo } from 'react';
import { View } from 'react-native';
import { predictor, type Prediction } from '@/core/prediction';
import { exerciseProgress, type Range } from '@/core/stats';
import type { Workout } from '@/core/types';
import { formatNumber, formatWeight, kgToUnit } from '@/core/units';
import { formatDate, t } from '@/i18n';
import { useApp } from '@/store/store';
import { space, useTheme } from '@/theme';
import { ChartCard, TimeChart, type Series } from './charts';
import { Icon } from './Icon';
import { Notice, Row, Text } from './ui';

const HORIZON_WEEKS = 8;

/** FR-27 weight progress and FR-28/29 prediction for one exercise. */
export function ExerciseProgressCharts({ exerciseId, exerciseName, range, workouts }: { exerciseId: string; exerciseName: string; range: Range; workouts: Workout[] }) {
  const { c } = useTheme();
  const unit = useApp((s) => s.data.settings.settings.unit);
  const now = useNow(60_000);
  const inRange = useMemo(() => exerciseProgress(workouts, exerciseId, range, now), [workouts, exerciseId, range, now]);
  const allTime = useMemo(() => exerciseProgress(workouts, exerciseId, 'all', now), [workouts, exerciseId, now]);
  const e1rmPred = useMemo(() => predictor.predict(allTime.map((p) => ({ t: p.t, value: p.e1rmKg })), { now, horizonDays: HORIZON_WEEKS * 7 }), [allTime, now]);
  const topPred = useMemo(() => predictor.predict(allTime.map((p) => ({ t: p.t, value: p.topSetKg })), { now, horizonDays: HORIZON_WEEKS * 7 }), [allTime, now]);

  const fmt = (kg: number) => formatNumber(kgToUnit(kg, unit), 1);
  const e1rmSeries: Series = { key: 'e1rm', label: t('progress.e1rm'), color: c.series1, points: inRange.map((p) => ({ t: p.t, value: p.e1rmKg })) };
  const topSeries: Series = { key: 'top', label: t('progress.topSet'), color: c.series2, points: inRange.map((p) => ({ t: p.t, value: p.topSetKg })) };
  const dateCol = (ts: number) => formatDate(ts, { day: 'numeric', month: 'short', year: '2-digit' });

  return (
    <View style={{ gap: space.lg }}>
      <ChartCard
        testID="chart-weight-progress"
        title={`${t('progress.weightProgress')}: ${exerciseName}`}
        table={{
          columns: [t('common.date'), `${t('progress.topSet')} (${unit})`, `${t('progress.e1rm')} (${unit})`],
          rows: [...inRange].reverse().map((p) => [dateCol(p.t), fmt(p.topSetKg), fmt(p.e1rmKg)]),
        }}
      >
        {inRange.length ? (
          <TimeChart
            series={[e1rmSeries, topSeries]}
            format={fmt}
            accessibilityLabel={`${t('progress.weightProgress')} ${exerciseName}: ${inRange.length} sessions, latest top set ${formatWeight(inRange[inRange.length - 1].topSetKg, unit)}, estimated 1RM ${formatWeight(inRange[inRange.length - 1].e1rmKg, unit)}`}
          />
        ) : <Text variant="muted">{t('progress.noData')}</Text>}
      </ChartCard>
      <PredictionCard exerciseName={exerciseName} history={allTime} e1rm={e1rmPred} top={topPred} unit={unit} fmt={fmt} />
    </View>
  );
}

function PredictionCard({
  exerciseName, history, e1rm, top, unit, fmt,
}: { exerciseName: string; history: { t: number; topSetKg: number; e1rmKg: number }[]; e1rm: Prediction; top: Prediction; unit: string; fmt: (kg: number) => string }) {
  const { c } = useTheme();
  const title = `${t('progress.prediction')}: ${exerciseName}`;
  if (!e1rm.available || !top.available) {
    const p = e1rm.available ? top : e1rm;
    return (
      <ChartCard testID="chart-prediction" title={title} table={{ columns: [], rows: [] }}>
        <Notice>{!p.available ? t('progress.predictionNotEnough', { sessions: p.sessions, needSessions: p.needSessions, spanDays: p.spanDays, needDays: p.needDays }) : ''}</Notice>
      </ChartCard>
    );
  }
  const since = e1rm.fitted[0].t;
  const recent = history.filter((p) => p.t >= since);
  const lastE = e1rm.projected[e1rm.projected.length - 1];
  const lastT = top.projected[top.projected.length - 1];
  const series: Series[] = [
    { key: 'e1rm', label: t('progress.e1rm'), color: c.series1, points: recent.map((p) => ({ t: p.t, value: p.e1rmKg })) },
    { key: 'e1rm-f', label: t('progress.trend'), color: c.series1, points: e1rm.fitted, quiet: true },
    { key: 'top-f', label: t('progress.trend'), color: c.series2, points: top.fitted, quiet: true },
    { key: 'e1rm-p', label: `${t('progress.e1rm')} (${t('progress.estimate').toLowerCase()})`, color: c.series1, points: e1rm.projected, dashed: true },
    { key: 'top', label: t('progress.topSet'), color: c.series2, points: recent.map((p) => ({ t: p.t, value: p.topSetKg })) },
    { key: 'top-p', label: `${t('progress.topSet')} (${t('progress.estimate').toLowerCase()})`, color: c.series2, points: top.projected, dashed: true },
  ];
  const perWeek = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))} ${unit}`;
  return (
    <ChartCard
      testID="chart-prediction"
      title={title}
      right={
        <Row style={{ gap: 4, borderColor: c.border, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Icon name="info" color={c.textMuted} size={14} />
          <Text variant="small" style={{ fontWeight: '700' }}>{t('progress.estimate')}</Text>
        </Row>
      }
      summary={
        <View style={{ gap: 2 }}>
          <Text variant="label">
            {t('progress.predictionIn', { weeks: HORIZON_WEEKS, value: `${fmt(lastE.value)} ${unit}` })} ({t('progress.e1rm')}), {fmt(lastT.value)} {unit} ({t('progress.topSet')})
          </Text>
          <Text variant="small">{t('progress.predictionTrend', { value: perWeek(e1rm.slopePerWeek) })} ({t('progress.e1rm')}) · {perWeek(top.slopePerWeek)} ({t('progress.topSet')})</Text>
        </View>
      }
      table={{
        columns: [t('common.date'), `${t('progress.e1rm')} (${unit})`, `${t('progress.topSet')} (${unit})`, ''],
        rows: e1rm.projected.map((p, i) => [formatDate(p.t, { day: 'numeric', month: 'short' }), fmt(p.value), fmt(top.projected[i].value), i === 0 ? '' : t('progress.estimate')]),
      }}
    >
      <TimeChart
        series={series}
        format={fmt}
        estimateFrom={e1rm.projected[0].t}
        accessibilityLabel={`${title}. ${t('progress.estimate')}. ${t('progress.predictionIn', { weeks: HORIZON_WEEKS, value: `${fmt(lastE.value)} ${unit}` })}`}
      />
      <Text variant="small">{t('progress.predictionNote', { sessions: e1rm.sessionsUsed })}</Text>
    </ChartCard>
  );
}
