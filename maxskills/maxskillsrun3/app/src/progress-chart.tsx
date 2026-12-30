import { Chart } from '@/chart';
import { useTheme } from '@/constants/theme';
import { inRange, type Range } from '@/core/stats';
import { DAY, MIN_SESSIONS, MIN_SPAN_DAYS, linearTrend, progressPoints, type Predictor } from '@/core/strength';
import type { Session } from '@/core/types';
import { toDisplay } from '@/core/units';
import { t } from '@/i18n';
import { useUnit } from '@/units';
import { Card, T } from '@/ui';

const HORIZON_DAYS = 56;

// Top-set weight and estimated 1RM over time (FR-27), plus the trend projection (FR-28, FR-29).
export function ProgressChart({ sessions, exerciseId, range, predictor = linearTrend }: {
  sessions: Session[]; exerciseId: string; range: Range; predictor?: Predictor;
}) {
  const c = useTheme();
  const unit = useUnit();
  const all = progressPoints(sessions, exerciseId);
  const shown = inRange(all, range);
  const d = (v: number) => toDisplay(v, unit);
  const top = all.map((p) => ({ t: p.t, v: p.topSet }));
  const e1 = all.map((p) => ({ t: p.t, v: p.e1rm }));
  // The trend uses all history so a short display range doesn't distort it.
  const predTop = predictor(top, HORIZON_DAYS);
  const predE1 = predictor(e1, HORIZON_DAYS);
  const fmt = (v: number) => `${Math.round(v * 10) / 10} ${unit}`;
  const conv = (pts: { t: number; v: number }[]) => pts.map((p) => ({ t: p.t, v: d(p.v) }));

  return (
    <>
      <Card>
        <T kind="heading">{t('Weight progress')}</T>
        <Chart
          title={t('Weight progress')}
          format={fmt}
          series={[
            { label: t('Estimated 1RM'), color: c.series1, points: shown.map((p) => ({ t: p.t, v: d(p.e1rm) })) },
            { label: t('Top set'), color: c.series2, points: shown.map((p) => ({ t: p.t, v: d(p.topSet) })) },
          ]}
        />
      </Card>
      <Card>
        <T kind="heading">{t('Prediction (estimate)')}</T>
        {predTop && predE1 ? (
          <>
            <T kind="secondary">
              {t('If you keep training like the last {n} sessions, this is where the trend line points over the next 8 weeks. It is an estimate from your past results, not training or medical advice.', { n: all.length })}
            </T>
            <Chart
              title={t('Prediction (estimate)')}
              format={fmt}
              series={[
                { label: t('Estimated 1RM'), color: c.series1, points: conv(e1.slice(-12)) },
                { label: t('1RM trend (estimate)'), color: c.series1, points: conv(predE1.future), dashed: true },
                { label: t('Top set'), color: c.series2, points: conv(top.slice(-12)) },
                { label: t('Top set trend (estimate)'), color: c.series2, points: conv(predTop.future), dashed: true },
              ]}
            />
            <T kind="secondary">
              {t('Trend: {e1} per week (estimated 1RM), {top} per week (top set).', {
                e1: `${predE1.perWeek >= 0 ? '+' : ''}${fmt(d(predE1.perWeek))}`,
                top: `${predTop.perWeek >= 0 ? '+' : ''}${fmt(d(predTop.perWeek))}`,
              })}
            </T>
          </>
        ) : (
          <T kind="secondary">
            {t('A prediction appears after at least {n} workouts with this exercise spread over {days} days or more. So far: {have}.', {
              n: MIN_SESSIONS, days: MIN_SPAN_DAYS,
              have: all.length ? t('{n} workouts over {days} days', { n: all.length, days: Math.round((all[all.length - 1].t - all[0].t) / DAY) }) : t('none'),
            })}
          </T>
        )}
      </Card>
    </>
  );
}
