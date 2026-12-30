import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { countWorkouts, durations, exerciseProgress, inRange, Period, Range, volume } from '../logic/stats';
import { predict, MIN_SESSIONS, MIN_SPAN_DAYS } from '../logic/predict';
import { toDisplay, fromDisplay } from '../logic/units';
import { uid } from '../logic/id';
import { Chart } from '../Chart';
import { Button, Card, confirm, Field, Row, Screen, Segmented, Txt } from '../ui';

const RANGES: [Range, string][] = [['week', 'Week'], ['month', 'Month'], ['6months', '6 mo'], ['year', 'Year'], ['all', 'All']];
const PERIODS: [Period, string][] = [['week', 'Per week'], ['month', 'Per month'], ['year', 'Per year']];
const PREDICT_FIT_RANGE: Range = '6months'; // the trend is fitted to recent history so old plateaus don't dominate

function ExerciseChips({ ids, value, onChange, allowAll }: { ids: string[]; value: string | null; onChange: (id: string | null) => void; allowAll?: boolean }) {
  const t = useTheme();
  const { exerciseName } = useStore();
  const opts: (string | null)[] = allowAll ? [null, ...ids] : ids;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup">
      {opts.map((id) => {
        const on = id === value;
        return (
          <Pressable key={id ?? 'all'} onPress={() => onChange(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1.5,
              borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accent : t.card }}>
            <Txt style={{ color: on ? t.accentText : t.text, fontSize: 15 }}>{id ? exerciseName(id) : 'All exercises'}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Stats() {
  const t = useTheme();
  const { data, unit, bodyweights, upsert, remove } = useStore();
  const ws = data.workouts;
  const [range, setRange] = useState<Range>('month');
  const [period, setPeriod] = useState<Period>('week');
  const [volEx, setVolEx] = useState<string | null>(null);
  const doneIds = useMemo(() => [...new Set(ws.filter((w) => !w.deleted && w.endedAt).flatMap((w) => w.exercises.map((e) => e.exerciseId)))], [ws]);
  const [progEx, setProgEx] = useState<string | null>(null);
  const prog = progEx ?? doneIds[0] ?? null;

  const counts = inRange(countWorkouts(ws, period), range);
  const durs = inRange(durations(ws), range);
  const vol = volume(ws, volEx ?? undefined);
  const volIn = inRange(vol.perSession, range);
  const disp = (v: number) => toDisplay(v, unit);

  const progress = prog ? exerciseProgress(ws, prog) : [];
  const topPts = progress.map((p) => ({ t: p.t, value: disp(p.top) }));
  const e1Pts = progress.map((p) => ({ t: p.t, value: disp(p.e1rm) }));
  const predTop = predict(inRange(topPts, PREDICT_FIT_RANGE));
  const predE1 = predict(inRange(e1Pts, PREDICT_FIT_RANGE));

  const [bwText, setBwText] = useState('');
  const [bwDate, setBwDate] = useState(new Date().toISOString().slice(0, 10));
  const bwValid = parseFloat(bwText.replace(',', '.')) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(bwDate) && !isNaN(Date.parse(bwDate));
  const bwPts = inRange(bodyweights.map((b) => ({ t: Date.parse(b.date), value: disp(b.weight) })), range);

  return (
    <Screen title="Statistics">
      <Segmented label="Time range for graphs" value={range} options={RANGES} onChange={setRange} />

      <Card>
        <Txt h={2}>Workouts</Txt>
        <Segmented label="Group workouts by" value={period} options={PERIODS} onChange={setPeriod} />
        <Txt muted>{(n => `${n} workout${n === 1 ? '' : 's'} in this range`)(counts.reduce((a, c) => a + c.value, 0))}</Txt>
        <Chart bars title="Number of workouts" series={[{ label: 'Workouts', points: counts, color: t.accent }]} />
      </Card>

      <Card>
        <Txt h={2}>Workout duration</Txt>
        {durs.length > 0 && <Txt muted>Average {Math.round(durs.reduce((a, d) => a + d.value, 0) / durs.length)} min</Txt>}
        <Chart title="Workout duration in minutes" unit="min" series={[{ label: 'Minutes', points: durs, color: t.accent }]} />
      </Card>

      <Card>
        <Txt h={2}>Sets and reps</Txt>
        <ExerciseChips allowAll ids={doneIds} value={volEx} onChange={setVolEx} />
        <Txt muted>In this range: {volIn.reduce((a, s) => a + s.sets, 0)} sets, {volIn.reduce((a, s) => a + s.reps, 0)} reps · All time: {vol.sets} sets, {vol.reps} reps</Txt>
        <Chart title="Completed sets per workout" series={[{ label: 'Sets', points: volIn.map((s) => ({ t: s.t, value: s.sets })), color: t.accent }]} />
        <Chart title="Reps per workout" series={[{ label: 'Reps', points: volIn.map((s) => ({ t: s.t, value: s.reps })), color: t.success }]} />
      </Card>

      <Card>
        <Txt h={2}>Weight progress</Txt>
        {!doneIds.length ? <Txt muted>Finish a workout to see progress per exercise.</Txt> : (
          <>
            <ExerciseChips ids={doneIds} value={prog} onChange={setProgEx} />
            <Chart title="Top-set weight and estimated 1RM" unit={unit} series={[
              { label: `Top set (${unit})`, points: inRange(topPts, range), color: t.accent },
              { label: `Estimated 1RM (${unit})`, points: inRange(e1Pts, range), color: t.success },
            ]} />
            <Txt h={2} style={{ marginTop: 8 }}>Prediction (estimate)</Txt>
            {predTop && predE1 ? (
              <>
                <Chart title="Predicted progress, estimate only" unit={unit} series={[
                  { label: 'Top set', points: inRange(topPts, PREDICT_FIT_RANGE), color: t.accent },
                  { label: 'Top set trend (estimate)', points: predTop.points, color: t.accent, dashed: true },
                  { label: 'Est. 1RM', points: inRange(e1Pts, PREDICT_FIT_RANGE), color: t.success },
                  { label: 'Est. 1RM trend (estimate)', points: predE1.points, color: t.predict, dashed: true },
                ]} />
                <Txt muted style={{ fontSize: 14 }}>
                  Estimate: if your recent trend continues, in 8 weeks your top set could be about {predTop.points[predTop.points.length - 1].value.toFixed(1)} {unit} and
                  your estimated 1RM about {predE1.points[predE1.points.length - 1].value.toFixed(1)} {unit}. Based on a straight trend line over the last 6 months.
                  This is not training or medical advice.
                </Txt>
              </>
            ) : (
              <Txt muted>A prediction appears once you have logged this exercise in at least {MIN_SESSIONS} workouts spread over {MIN_SPAN_DAYS} days or more.</Txt>
            )}
          </>
        )}
      </Card>

      <Card>
        <Txt h={2}>Bodyweight</Txt>
        <Row style={{ alignItems: 'flex-end' }}>
          <Field style={{ flex: 1 }} label={`Weight (${unit})`} value={bwText} onChangeText={setBwText} inputMode="decimal" keyboardType="decimal-pad" />
          <Field style={{ flex: 1 }} label="Date (YYYY-MM-DD)" value={bwDate} onChangeText={setBwDate} maxLength={10} />
        </Row>
        <Button title="Log bodyweight" disabled={!bwValid} onPress={() => {
          const weight = fromDisplay(parseFloat(bwText.replace(',', '.')), unit);
          const same = bodyweights.find((b) => b.date === bwDate); // one entry per day; a new value replaces it
          upsert('bodyweights', { id: same?.id ?? uid(), updatedAt: Date.now(), date: bwDate, weight });
          setBwText('');
        }} />
        <Chart title="Bodyweight over time" unit={unit} series={[{ label: 'Bodyweight', points: bwPts, color: t.accent }]} />
        {bodyweights.slice(-5).reverse().map((b) => (
          <Row key={b.id} style={{ justifyContent: 'space-between' }}>
            <Txt>{b.date}: {disp(Math.round(b.weight * 10) / 10)} {unit}</Txt>
            <Button small kind="ghost" title="Delete" label={`Delete bodyweight entry ${b.date}`} onPress={async () => {
              if (await confirm('Delete entry?', `Bodyweight for ${b.date} will be deleted.`)) remove('bodyweights', b.id);
            }} />
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
