import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { predictSeries, MIN_SESSIONS, MIN_SPAN_DAYS } from '../core/prediction';
import { exerciseProgress, filterRange } from '../core/stats';
import type { Range } from '../core/stats';
import { formatWeight, kgToUnit, round } from '../core/units';
import { t } from '../i18n';
import { useNow, useUnit } from '../lib/hooks';
import { useData } from '../store/data';
import { space, useTheme } from '../theme';
import { LineChart } from './Charts';
import type { Series } from './Charts';
import { Banner, H2, Muted } from './ui';

/** FR-27 (top set + e1RM over time) and FR-28/29 (prediction, shown only with enough data). */
export function ExerciseProgress({ exerciseId, range }: { exerciseId: string; range: Range }) {
  const th = useTheme();
  const unit = useUnit();
  const sessions = useData((s) => s.sessions);
  const progress = useMemo(() => exerciseProgress(exerciseId, sessions), [exerciseId, sessions]);
  const now = useNow(60000);
  const inRange = filterRange(progress, range, now);
  const conv = (kg: number) => round(kgToUnit(kg, unit), 1);

  const topSeries = progress.map((p) => ({ t: p.t, value: p.topSetKg }));
  const e1Series = progress.filter((p) => p.e1rmKg !== null).map((p) => ({ t: p.t, value: p.e1rmKg! }));
  const topPred = useMemo(() => predictSeries(topSeries), [progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const e1Pred = useMemo(() => predictSeries(e1Series), [progress]); // eslint-disable-line react-hooks/exhaustive-deps

  const toUnit = (pts: { t: number; value: number }[]) => pts.map((p) => ({ t: p.t, value: conv(p.value) }));
  const series: Series[] = [
    { label: t('stats.topSet'), points: toUnit(inRange.map((p) => ({ t: p.t, value: p.topSetKg }))), color: th.primary, marker: 'circle' },
    { label: t('stats.e1rm'), points: toUnit(inRange.filter((p) => p.e1rmKg !== null).map((p) => ({ t: p.t, value: p.e1rmKg! }))), color: th.series2, marker: 'square' },
  ];

  const elig = e1Pred.eligibility.ok ? e1Pred.eligibility : topPred.eligibility;
  const predSeries: Series[] = [];
  const rangeHistory = (pts: { t: number; value: number }[]) => toUnit(filterRange(pts, range, now));
  if (topPred.result) {
    predSeries.push({ label: `${t('stats.topSet')} – ${t('stats.history')}`, points: rangeHistory(topSeries), color: th.primary, marker: 'circle' });
    predSeries.push({ label: `${t('stats.topSet')} – ${t('stats.projected')}`, points: toUnit(topPred.result.projected), color: th.primary, dashed: true, marker: 'none' });
  }
  if (e1Pred.result) {
    predSeries.push({ label: `${t('stats.e1rm')} – ${t('stats.history')}`, points: rangeHistory(e1Series), color: th.series2, marker: 'square' });
    predSeries.push({ label: `${t('stats.e1rm')} – ${t('stats.projected')}`, points: toUnit(e1Pred.result.projected), color: th.series2, dashed: true, marker: 'none' });
  }
  const weeks = topPred.result || e1Pred.result ? Math.round(((topPred.result ?? e1Pred.result)!.projected.at(-1)!.t - now) / (7 * 86400000)) : 0;

  return (
    <View style={{ gap: space.md }}>
      <H2>{t('stats.progress')}</H2>
      <LineChart label={t('stats.progress')} series={series} yFormat={(v) => String(v)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <H2>{t('stats.prediction')}</H2>
        <View style={{ borderWidth: 1.5, borderColor: th.warning, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
          <Text style={{ color: th.warning, fontWeight: '800', fontSize: 12 }}>{t('stats.estimate')}</Text>
        </View>
      </View>
      {predSeries.length ? (
        <>
          <LineChart label={t('stats.prediction')} series={predSeries} yFormat={(v) => String(v)} />
          {topPred.result ? (
            <Muted>
              {t('stats.topSet')}: {t('stats.predictionTrend', { value: formatWeight(topPred.result.slopePerWeek, unit, true, 1) })} ·{' '}
              {t('stats.predictionIn', { weeks: Math.max(1, weeks), value: formatWeight(topPred.result.projected.at(-1)!.value, unit, true, 1) })}
            </Muted>
          ) : null}
          {e1Pred.result ? (
            <Muted>
              {t('stats.e1rm')}: {t('stats.predictionTrend', { value: formatWeight(e1Pred.result.slopePerWeek, unit, true, 1) })} ·{' '}
              {t('stats.predictionIn', { weeks: Math.max(1, weeks), value: formatWeight(e1Pred.result.projected.at(-1)!.value, unit, true, 1) })}
            </Muted>
          ) : null}
          <Banner kind="warning">{t('stats.predictionDisclaimer')}</Banner>
        </>
      ) : (
        <Banner kind="info">
          {t('stats.predictionNeedMore', {
            sessions: MIN_SESSIONS,
            days: MIN_SPAN_DAYS,
            have: elig.ok ? 0 : elig.sessions,
            span: elig.ok ? 0 : Math.floor(elig.spanDays),
          })}
        </Banner>
      )}
    </View>
  );
}
