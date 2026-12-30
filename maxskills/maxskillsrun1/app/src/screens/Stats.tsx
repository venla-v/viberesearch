import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { live, remove, upsert, useStore } from '../store';
import { Button, Card, Field, H2, notify, Row, Screen, Txt } from '../ui';
import { Chart } from '../Chart';
import { useExerciseName } from '../ExercisePicker';
import { useTheme } from '../theme';
import { t } from '../i18n';
import { durationSeries, progressSeries, rangeStart, volumeSeries, workoutCounts, type Range } from '../logic/stats';
import { MIN_DAYS, MIN_SESSIONS, predictTrend } from '../logic/prediction';
import { formatWeight, kgToUnit, unitToKg } from '../logic/units';
import { uid } from '../logic/id';

const RANGES: Range[] = ['week', 'month', '6m', 'year', 'all'];
const today = () => new Date().toISOString().slice(0, 10);

function Chips<T extends string>({ options, value, onChange, label }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <ScrollView horizontal accessibilityLabel={label} style={{ flexGrow: 0, marginBottom: 10 }} contentContainerStyle={{ gap: 6 }}>
      {options.map((o) => <Button key={o.key} small label={o.label} selected={o.key === value} onPress={() => onChange(o.key)} />)}
    </ScrollView>
  );
}

export function StatsScreen() {
  const th = useTheme();
  const sessions = live(useStore((s) => s.data.sessions));
  const bodyweights = live(useStore((s) => s.data.bodyweights)).sort((a, b) => a.date.localeCompare(b.date));
  const unit = useStore((s) => s.data.settings.unit);
  const name = useExerciseName();
  const [range, setRange] = useState<Range>('month');
  const now = Date.now();

  const done = [...new Set([...sessions].sort((a, b) => b.startedAt - a.startedAt).flatMap((s) => s.exercises.map((e) => e.exerciseId)))];
  const [exId, setExId] = useState<string>('');
  const [volEx, setVolEx] = useState<string>('');
  const ex = done.includes(exId) ? exId : done[0];

  const bucket = range === 'week' ? 'day' : range === 'month' || range === '6m' ? 'week' : 'month';
  const counts = workoutCounts(sessions, bucket, range, now);
  const total = counts.reduce((a, b) => a + b.value, 0);
  const vol = volumeSeries(sessions, range, now, volEx || undefined);
  const conv = (v: number) => kgToUnit(v, unit);

  // Fit on all history so a short display range still gets a trend; show only the selected range.
  const prog = ex ? progressSeries(sessions, ex, 'all', now) : [];
  const from = rangeStart(range, now);
  const shown = prog.filter((p) => p.t >= from);
  const top = prog.map((p) => ({ t: p.t, value: conv(p.topSet) }));
  const e1 = prog.map((p) => ({ t: p.t, value: conv(p.e1rm) }));
  const predTop = predictTrend(top, 28);
  const predE1 = predictTrend(e1, 28);

  const [bw, setBw] = useState('');
  const [bwDate, setBwDate] = useState(today());
  const addBw = () => {
    const v = Number(bw.replace(',', '.'));
    if (!(v > 0 && v < 1000) || !/^\d{4}-\d{2}-\d{2}$/.test(bwDate) || Number.isNaN(Date.parse(bwDate))) return notify(t.stats.logBodyweight, t.history.timeFormat.replace(' HH:MM', ''));
    upsert('bodyweights', { id: uid(), updatedAt: 0, date: bwDate, weight: unitToKg(v, unit) });
    setBw('');
  };
  const bwShown = bodyweights.filter((b) => Date.parse(b.date) >= from);

  return (
    <Screen>
      <Chips label={t.stats.range} value={range} onChange={setRange} options={RANGES.map((r) => ({ key: r, label: t.stats.ranges[r] }))} />

      <Card>
        <H2>{t.stats.workouts}</H2>
        <Txt style={{ marginBottom: 8 }}>{t.stats.workoutsIn(total)}</Txt>
        <Chart bars series={[{ label: t.stats.workouts, color: th.series1, points: counts.map((c) => ({ t: c.start, value: c.value })) }]} />
      </Card>

      <Card>
        <H2>{t.stats.durations}</H2>
        <Chart unit="min" series={[{ label: t.stats.durations, color: th.series1, points: durationSeries(sessions, range, now) }]} />
      </Card>

      <Card>
        <H2>{t.stats.volume}</H2>
        <Chips label={t.stats.chooseExercise} value={volEx} onChange={setVolEx}
          options={[{ key: '', label: t.stats.allExercises }, ...done.map((id) => ({ key: id, label: name(id) }))]} />
        <Txt style={{ marginBottom: 6 }}>{t.stats.sets}: {vol.reduce((a, p) => a + p.sets, 0)} · {t.stats.reps}: {vol.reduce((a, p) => a + p.reps, 0)}</Txt>
        <Txt muted style={{ fontSize: 14 }}>{t.stats.sets}</Txt>
        <Chart bars series={[{ label: t.stats.sets, color: th.series1, points: vol.map((p) => ({ t: p.t, value: p.sets })) }]} />
        <Txt muted style={{ fontSize: 14 }}>{t.stats.reps}</Txt>
        <Chart bars series={[{ label: t.stats.reps, color: th.series2, points: vol.map((p) => ({ t: p.t, value: p.reps })) }]} />
      </Card>

      <Card>
        <H2>{t.stats.progress}</H2>
        {!ex ? <Txt muted>{t.stats.noData}</Txt> : (
          <>
            <Chips label={t.stats.chooseExercise} value={ex} onChange={setExId} options={done.map((id) => ({ key: id, label: name(id) }))} />
            <Chart unit={unit} series={[
              { label: t.stats.topSet, color: th.series1, points: shown.map((p) => ({ t: p.t, value: conv(p.topSet) })) },
              { label: t.stats.e1rm, color: th.series2, points: shown.map((p) => ({ t: p.t, value: conv(p.e1rm) })) },
            ]} />
            <H2>{t.stats.prediction}</H2>
            {predTop && predE1 ? (
              <>
                <Txt muted style={{ fontSize: 14, marginBottom: 6 }}>{t.stats.predictionNote}</Txt>
                <Chart unit={unit} series={[
                  { label: t.stats.topSet, color: th.series1, points: top.filter((p) => p.t >= from) },
                  { label: `${t.stats.topSet} (${t.stats.estimate})`, color: th.series1, dashed: true, points: predTop.projected },
                  { label: t.stats.e1rm, color: th.series2, points: e1.filter((p) => p.t >= from) },
                  { label: `${t.stats.e1rm} (${t.stats.estimate})`, color: th.series2, dashed: true, points: predE1.projected },
                ]} />
                <Txt style={{ fontSize: 14 }}>{t.stats.topSet}: {t.stats.perWeek(`${predTop.perWeek >= 0 ? '+' : ''}${predTop.perWeek.toFixed(1)} ${unit}`)} · {t.stats.in4w(`${predTop.projected.at(-1)!.value.toFixed(1)} ${unit}`)}</Txt>
                <Txt style={{ fontSize: 14 }}>{t.stats.e1rm}: {t.stats.perWeek(`${predE1.perWeek >= 0 ? '+' : ''}${predE1.perWeek.toFixed(1)} ${unit}`)} · {t.stats.in4w(`${predE1.projected.at(-1)!.value.toFixed(1)} ${unit}`)}</Txt>
              </>
            ) : <Txt muted>{t.stats.notEnough(MIN_SESSIONS, MIN_DAYS)}</Txt>}
          </>
        )}
      </Card>

      <Card>
        <H2>{t.stats.bodyweight}</H2>
        <Chart unit={unit} series={[{ label: t.stats.bodyweight, color: th.series1, points: bwShown.map((b) => ({ t: Date.parse(b.date), value: conv(b.weight) })) }]} />
        <Row style={{ alignItems: 'flex-end', marginTop: 8 }} wrap>
          <Field label={`${t.stats.bodyweight} (${unit})`} value={bw} onChangeText={setBw} inputMode="decimal" keyboardType="decimal-pad" style={{ width: 120 }} />
          <Field label={t.stats.date} value={bwDate} onChangeText={setBwDate} style={{ width: 150 }} />
          <Button variant="primary" label={t.stats.logBodyweight} onPress={addBw} style={{ marginBottom: 12 }} />
        </Row>
        {[...bodyweights].reverse().slice(0, 5).map((b) => (
          <Row key={b.id} style={{ justifyContent: 'space-between' }}>
            <Txt>{b.date}: {formatWeight(b.weight, unit)} {unit}</Txt>
            <Button small variant="ghost" label="✕" a11y={`${t.common.delete} ${b.date}`} onPress={() => remove('bodyweights', b.id)} />
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
