import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useStore } from '../store';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { Btn, Card, Chips, Field, H2, Muted, notify, Row, Screen } from '../ui';
import { Chart, Series, shortDate } from '../charts';
import {
  bucketFor, durations, exerciseProgress, Range, RANGES, rangeStart, repCounts, setCounts, workoutCounts, Point,
} from '../core/stats';
import { finishedSessions } from '../core/history';
import { linearTrend } from '../core/predict';
import { formatWeight, fromDisplay, parseNumber, toDisplay } from '../core/units';
import { uid } from '../core/workout';
import { exName } from './Exercises';

const DAY = 86400000;
const monthLabel = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
const localDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const isoDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function StatsScreen() {
  const { data, upsert, remove } = useStore();
  const c = useTheme();
  const unit = data.settings.unit;
  const [range, setRange] = useState<Range>('month');
  const now = Date.now();
  const sessions = data.sessions;
  const bucketX = bucketFor(range) === 'month' ? monthLabel : shortDate;
  const kg = (p: Point) => ({ x: p.x, y: toDisplay(p.y, unit) });
  const fmtW = (v: number) => `${+v.toFixed(1)}`;

  // Exercises with history, most recently trained first.
  const trained = useMemo(() => {
    const ids: string[] = [];
    finishedSessions(sessions).forEach(s => s.exercises.forEach(e => {
      if (e.sets.some(x => x.completed) && !ids.includes(e.exerciseId)) ids.push(e.exerciseId);
    }));
    return ids;
  }, [sessions]);
  const [exId, setExId] = useState<string | undefined>(undefined);
  const exercise = exId ?? trained[0];
  const [volumeEx, setVolumeEx] = useState<string>('all');
  const exOptions = trained.map(id => ({ value: id, label: exName(data, id) }));

  const counts = workoutCounts(sessions, range, now);
  const progress = exercise ? exerciseProgress(sessions, exercise, range, now) : [];
  const recent = exercise ? exerciseProgress(sessions, exercise, 'all', now).filter(p => p.x >= now - 120 * DAY) : [];
  const predE = linearTrend(recent.map(p => ({ x: p.x, y: p.e1rm })), now);
  const predT = linearTrend(recent.map(p => ({ x: p.x, y: p.topSet })), now);

  const [bwText, setBwText] = useState('');
  const bodyweights = data.bodyweights.filter(b => !b.deleted).sort((a, b) => a.date.localeCompare(b.date));
  const bwPoints = bodyweights.filter(b => localDay(b.date) >= rangeStart(range, now)).map(b => ({ x: localDay(b.date), y: toDisplay(b.weightKg, unit) }));
  const logBw = () => {
    const bw = parseNumber(bwText);
    if (!(bw > 0 && bw < 1000)) return notify(t.stats.invalidWeight);
    const date = isoDay(now);
    const existing = bodyweights.find(b => b.date === date); // one entry per day; re-logging corrects it
    upsert('bodyweights', { id: existing?.id ?? uid(), updatedAt: 0, date, weightKg: fromDisplay(bw, unit) });
    setBwText('');
  };

  const vEx = volumeEx === 'all' ? undefined : volumeEx;

  return (
    <Screen title={t.stats.title}>
      <Chips label={t.stats.range} options={RANGES.map(r => ({ value: r, label: t.range[r] }))} value={range} onChange={setRange} />

      <Card>
        <H2>{t.stats.workouts}</H2>
        <Text style={{ color: c.text, fontSize: 28, fontWeight: '700' }}>{counts.reduce((a, p) => a + p.y, 0)}</Text>
        <Muted>{t.stats.workoutsTotal(counts.reduce((a, p) => a + p.y, 0))}</Muted>
        <Chart type="bar" title={t.stats.workouts} series={[{ label: t.stats.workouts, color: c.series1, points: counts }]} formatX={bucketX} formatY={v => `${Math.round(v)}`} />
      </Card>

      <Card>
        <H2>{t.stats.duration}</H2>
        <Chart title={t.stats.duration} series={[{ label: t.stats.duration, color: c.series1, points: durations(sessions, range, now) }]} formatY={v => `${Math.round(v)}`} />
      </Card>

      <Card>
        <H2>{t.stats.setsReps}</H2>
        <Chips label={t.stats.chooseExercise} options={[{ value: 'all', label: t.stats.overall }, ...exOptions]} value={volumeEx} onChange={setVolumeEx} />
        <Muted>{t.stats.sets}</Muted>
        <Chart type="bar" title={t.stats.sets} series={[{ label: t.stats.sets, color: c.series1, points: setCounts(sessions, range, vEx, now) }]} formatX={bucketX} formatY={v => `${Math.round(v)}`} />
        <Muted>{t.stats.reps}</Muted>
        <Chart type="bar" title={t.stats.reps} series={[{ label: t.stats.reps, color: c.series1, points: repCounts(sessions, range, vEx, now) }]} formatX={bucketX} formatY={v => `${Math.round(v)}`} />
      </Card>

      <Card>
        <H2>{t.stats.progress} ({unit})</H2>
        {!exercise ? <Muted>{t.stats.noData}</Muted> : (
          <>
            <Chips label={t.stats.chooseExercise} options={exOptions} value={exercise} onChange={setExId} />
            <Chart title={`${t.stats.progress} ${exName(data, exercise)}`} formatY={fmtW} series={[
              { label: t.stats.e1rm, color: c.series1, points: progress.map(p => kg({ x: p.x, y: p.e1rm })) },
              { label: t.stats.topSet, color: c.series2, points: progress.map(p => kg({ x: p.x, y: p.topSet })) },
            ]} />
          </>
        )}
      </Card>

      {exercise && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>{t.stats.prediction}: {exName(data, exercise)}</H2>
            {/* FR-29: always labelled as an estimate */}
            <View style={{ borderWidth: 1, borderColor: c.text, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>{t.stats.predictionBadge}</Text>
            </View>
          </Row>
          {predE && predT ? (
            <>
              <Chart title={t.stats.prediction} formatY={fmtW} series={[
                { label: t.stats.e1rm, color: c.series1, points: recent.map(p => kg({ x: p.x, y: p.e1rm })) },
                { label: t.stats.topSet, color: c.series2, points: recent.map(p => kg({ x: p.x, y: p.topSet })) },
                { label: t.stats.e1rm, color: c.series1, points: predE.points.map(kg), dashed: true },
                { label: t.stats.topSet, color: c.series2, points: predT.points.map(kg), dashed: true },
              ] as Series[]} />
              <Muted>{t.stats.predictionNote(`${predE.perWeek >= 0 ? '+' : ''}${formatWeight(predE.perWeek, unit)}`, unit)}</Muted>
            </>
          ) : <Muted>{t.stats.predictionNeedsData}</Muted>}
        </Card>
      )}

      <Card>
        <H2>{t.stats.bodyweight} ({unit})</H2>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Field label={t.stats.bodyweightPlaceholder(unit)} value={bwText} onChangeText={setBwText} keyboardType="decimal-pad" inputMode="decimal" style={{ flex: 1 }} />
          <Btn kind="primary" label={t.stats.logBodyweight} onPress={logBw} />
        </Row>
        <Chart title={t.stats.bodyweight} series={[{ label: t.stats.bodyweight, color: c.series1, points: bwPoints }]} formatY={fmtW} />
        {bodyweights.slice(-5).reverse().map(b => (
          <Row key={b.id} style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontSize: 16 }}>{shortDate(localDay(b.date))}: {formatWeight(b.weightKg, unit)} {unit}</Text>
            <Btn small kind="plain" label="✕" a11y={t.stats.deleteEntry(b.date)} onPress={() => remove('bodyweights', b.id)} />
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
