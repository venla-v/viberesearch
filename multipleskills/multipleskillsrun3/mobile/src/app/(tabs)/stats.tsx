import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { formatShortDate, t } from '@/i18n';
import { finishedWorkouts } from '@/lib/history';
import { MIN_SESSIONS, MIN_SPAN_DAYS, predict } from '@/lib/predict';
import { bodyweightSeries, bucketSize, durationSeries, exerciseProgress, inRange, periodTotals, RANGES, type Range } from '@/lib/stats';
import { formatWeight, fromDisplay, parseNumber, toDisplay } from '@/lib/units';
import { addBodyweight, deleteBodyweight } from '@/store/actions';
import { exerciseById, live, useStore } from '@/store/store';
import { BarChart, LineChart } from '@/ui/charts';
import { Button, Card, Chip, Chips, IconButton, Input, Row, Screen, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { useNow } from '@/ui/hooks';
import { useColors } from '@/ui/theme';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Stats() {
  const params = useLocalSearchParams<{ exercise?: string }>();
  const map = useStore((s) => s.workouts);
  const bwMap = useStore((s) => s.bodyweights);
  const unit = useStore((s) => s.settings.unit);
  const c = useColors();
  const [range, setRange] = useState<Range>('month');
  const [setsEx, setSetsEx] = useState<string | null>(null);
  // A manual pick only applies while the URL's exercise (from an exercise page) is unchanged.
  const [pick, setPick] = useState<{ from?: string; id: string } | null>(null);
  const setProgEx = (id: string) => setPick({ from: params.exercise, id });

  const now = useNow(60000);
  const workouts = useMemo(() => finishedWorkouts(live(map)), [map]);
  // Exercises the user has done, most frequent first.
  const doneExercises = useMemo(() => {
    const counts = new Map<string, number>();
    workouts.forEach((w) => new Set(w.exercises.map((e) => e.exerciseId)).forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [workouts]);
  const exId = (pick && pick.from === params.exercise ? pick.id : null) ?? params.exercise ?? doneExercises[0] ?? null;
  const exName = (id: string) => exerciseById(id)?.name ?? t('common.unknownExercise');

  const size = bucketSize(range);
  const fmtBucket = (tt: number) => (size === 'month' ? new Date(tt).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) : formatShortDate(tt));
  const totals = useMemo(() => periodTotals(workouts, range, now, setsEx ?? undefined), [workouts, range, setsEx, now]);
  const allTotals = useMemo(() => (setsEx ? periodTotals(workouts, range, now) : totals), [workouts, range, setsEx, totals, now]);
  const durations = inRange(durationSeries(workouts), range, now);
  const progress = useMemo(() => (exId ? exerciseProgress(workouts, exId) : []), [workouts, exId]);
  const progInRange = inRange(progress, range, now);
  const topPts = progInRange.map((p) => ({ t: p.t, v: toDisplay(p.topSet, unit) }));
  const e1Pts = progInRange.map((p) => ({ t: p.t, v: toDisplay(p.e1rm, unit) }));
  const topPred = predict(topPts);
  const e1Pred = predict(e1Pts);
  const bw = inRange(bodyweightSeries(live(bwMap)), range, now).map((p) => ({ ...p, v: toDisplay(p.v, unit) }));
  const fmt = (v: number) => String(Math.round(v * 10) / 10);

  const [bwText, setBwText] = useState('');
  const [bwDate, setBwDate] = useState(today());
  const [bwError, setBwError] = useState('');
  const logBw = () => {
    const v = parseNumber(bwText);
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(bwDate) || Number.isNaN(new Date(bwDate).getTime())) { setBwError(t('stats.bwInvalid')); return; }
    addBodyweight(bwDate, fromDisplay(v, unit));
    setBwText(''); setBwError('');
  };
  const recentBw = useMemo(() => live(bwMap).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5), [bwMap]);

  return (
    <Screen>
      <Chips label={t('stats.rangeLabel')} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: t(`stats.range.${r}`) }))} />

      <Card>
        <T v="h2">{t('stats.workouts')}</T>
        <T v="muted">{t('stats.workoutsTotal', { count: allTotals.reduce((n, b) => n + b.workouts, 0) })}</T>
        <BarChart title={t('stats.workouts')} data={allTotals.map((b) => ({ t: b.t, v: b.workouts }))} formatX={fmtBucket} />
      </Card>

      <Card>
        <T v="h2">{t('stats.duration')}</T>
        {durations.length > 0 && <T v="muted">{t('stats.durationAvg', { minutes: Math.round(durations.reduce((n, p) => n + p.v, 0) / durations.length) })}</T>}
        <LineChart title={t('stats.duration')} series={[{ label: t('history.duration'), points: durations }]} format={(v) => String(Math.round(v))} />
      </Card>

      <Card>
        <T v="h2">{t('stats.setsReps')}</T>
        <Row>
          <Chip label={t('stats.allExercises')} selected={setsEx === null} onPress={() => setSetsEx(null)} />
          {doneExercises.map((id) => <Chip key={id} label={exName(id)} selected={setsEx === id} onPress={() => setSetsEx(id)} />)}
        </Row>
        <T v="label">{t('stats.sets')}: {totals.reduce((n, b) => n + b.sets, 0)}</T>
        <BarChart title={t('stats.sets')} data={totals.map((b) => ({ t: b.t, v: b.sets }))} formatX={fmtBucket} />
        <T v="label">{t('stats.repsTotal')}: {totals.reduce((n, b) => n + b.reps, 0)}</T>
        <BarChart title={t('stats.repsTotal')} data={totals.map((b) => ({ t: b.t, v: b.reps }))} formatX={fmtBucket} />
      </Card>

      <Card>
        <T v="h2">{t('stats.progress')} ({unit})</T>
        {!exId ? <T v="muted">{t('stats.noExercises')}</T> : (
          <>
            <Row>{doneExercises.map((id) => <Chip key={id} label={exName(id)} selected={exId === id} onPress={() => setProgEx(id)} />)}</Row>
            <LineChart title={`${exName(exId)} ${t('stats.progress')}`} format={fmt}
              series={[{ label: t('stats.topSet'), points: topPts }, { label: t('stats.e1rm'), points: e1Pts }]} />
          </>
        )}
      </Card>

      {exId && (
        <Card>
          <T v="h2">{t('stats.prediction')}: {exName(exId)}</T>
          <T v="small" style={{ fontStyle: 'italic' }}>{t('stats.estimateNote')}</T>
          {topPred && e1Pred ? (
            <>
              <T v="label">{t('stats.predicted', { top: `${fmt(topPred.end.v)} ${unit}`, e1rm: `${fmt(e1Pred.end.v)} ${unit}` })}</T>
              <LineChart title={t('stats.prediction')} format={fmt} series={[
                { label: t('stats.topSet'), points: topPts },
                { label: t('stats.e1rm'), points: e1Pts },
                { label: `${t('stats.topSet')} ${t('stats.trend')}`, points: topPred.line, dashed: true },
                { label: `${t('stats.e1rm')} ${t('stats.trend')}`, points: e1Pred.line, dashed: true },
              ]} />
            </>
          ) : <T v="muted">{t('stats.notEnough', { sessions: MIN_SESSIONS, days: MIN_SPAN_DAYS })}</T>}
        </Card>
      )}

      <Card>
        <T v="h2">{t('stats.bodyweight')}</T>
        <Row style={{ alignItems: 'flex-end' }}>
          <Input label={t('stats.bwWeight', { unit })} value={bwText} onChangeText={setBwText} keyboardType="decimal-pad" inputMode="decimal" style={{ width: 130 }} testID="bw-weight" />
          <Input label={t('stats.bwDate')} value={bwDate} onChangeText={setBwDate} style={{ width: 170 }} />
          <Button v="primary" icon="add" label={t('stats.bwAdd')} onPress={logBw} />
        </Row>
        {bwError ? <T style={{ color: c.danger }} accessibilityLiveRegion="assertive">{bwError}</T> : null}
        <LineChart title={t('stats.bodyweight')} series={[{ label: t('stats.bodyweight'), points: bw }]} format={fmt} />
        {recentBw.map((b) => (
          <Row key={b.id} style={{ justifyContent: 'space-between' }}>
            <T>{b.date}: {formatWeight(b.weight, unit)} {unit}</T>
            <IconButton icon="trash-outline" color={c.danger} size={36} label={t('stats.bwDelete', { date: b.date })}
              onPress={async () => { if (await confirm(t('stats.bwDelete', { date: b.date }) + '?')) deleteBodyweight(b.id); }} />
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
