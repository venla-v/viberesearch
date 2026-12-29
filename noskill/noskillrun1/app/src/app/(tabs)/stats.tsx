import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { bodyweightSeries, bucketize, defaultPeriodFor, durationSeries, performedExerciseIds, toLocalDateString, totals } from '../../core/stats';
import type { Period, TimeRange } from '../../core/types';
import { formatDuration, formatWeight, kgToUnit, parseWeightInput, roundForDisplay } from '../../core/units';
import { formatDate, periodLabel, rangeLabel, strings } from '../../i18n';
import { actions, exerciseName, useStore } from '../../store/store';
import { BarChart, LineChart } from '../../ui/charts';
import { Button, Card, Field, Heading, IconButton, ListRow, Screen, Segmented, Small, Stat } from '../../ui/components';
import { bucketLabel, PERIODS, RANGES } from '../../ui/format';
import { useTheme } from '../../ui/theme';
import { showToast } from '../../ui/toast';

const s = strings.stats;

export default function Stats() {
  const workouts = useStore((st) => st.workouts);
  const bodyweights = useStore((st) => st.bodyweights);
  const unit = useStore((st) => st.settings.unit);
  const custom = useStore((st) => st.customExercises);
  const theme = useTheme();
  const [range, setRange] = useState<TimeRange>('month');
  const [period, setPeriod] = useState<Period>('week');
  const [exerciseFilter, setExerciseFilter] = useState<string>('all');
  const [bwDate, setBwDate] = useState(toLocalDateString(Date.now()));
  const [bwText, setBwText] = useState('');
  const [bwErr, setBwErr] = useState<string | null>(null);
  const now = Date.now();
  // Bucket by minute so memoised stats refresh over time without recomputing every render.
  const minute = Math.floor(now / 60000);

  const exId = exerciseFilter === 'all' ? undefined : exerciseFilter;
  const overall = useMemo(() => bucketize(workouts, period, range, now), [workouts, period, range, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const buckets = useMemo(() => (exId ? bucketize(workouts, period, range, now, exId) : overall), [workouts, period, range, minute, exId, overall]); // eslint-disable-line react-hooks/exhaustive-deps
  const tot = useMemo(() => totals(workouts, range, now), [workouts, range, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const exTot = useMemo(() => (exId ? totals(workouts, range, now, exId) : null), [workouts, range, minute, exId]); // eslint-disable-line react-hooks/exhaustive-deps
  const durations = useMemo(() => durationSeries(workouts, range, now), [workouts, range, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const bw = useMemo(() => bodyweightSeries(bodyweights, range, now), [bodyweights, range, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const performed = useMemo(() => performedExerciseIds(workouts), [workouts]);
  const name = (id: string) => exerciseName({ customExercises: custom }, id);

  const logBodyweight = () => {
    const kg = parseWeightInput(bwText, unit);
    try {
      if (kg == null || Number.isNaN(kg)) throw new Error('Enter a valid weight');
      actions.addBodyweight(bwDate.trim(), kg);
      setBwText('');
      setBwErr(null);
    } catch (e) {
      setBwErr((e as Error).message);
    }
  };

  const recentBw = bodyweights
    .filter((b) => !b.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  return (
    <Screen>
      <Segmented
        label={s.range}
        options={RANGES.map((r) => ({ value: r, label: rangeLabel(r) }))}
        value={range}
        onChange={(r) => {
          setRange(r);
          setPeriod(defaultPeriodFor(r));
        }}
        wrap
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        <Stat label={s.workouts} value={String(tot.workouts)} />
        <Stat label={s.sets} value={String(tot.sets)} />
        <Stat label={s.reps} value={String(tot.reps)} />
        <Stat label={s.avgDuration} value={formatDuration(tot.avgDurationSec)} />
      </View>

      <Card>
        <Heading level={3}>{s.workoutsOverTime}</Heading>
        <Segmented label={strings.stats.workoutsOverTime} options={PERIODS.map((p) => ({ value: p, label: periodLabel(p) }))} value={period} onChange={setPeriod} wrap />
        <BarChart
          title={`${s.workoutsOverTime}, ${periodLabel(period)}`}
          bars={overall.map((b) => ({ t: b.start, value: b.count }))}
          color={theme.chart[0]}
          labelFor={(t) => bucketLabel(t, period)}
        />
      </Card>

      <Card>
        <Heading level={3}>{s.durationOverTime}</Heading>
        <LineChart
          title={s.durationOverTime}
          series={[{ label: s.durationOverTime, points: durations, color: theme.chart[2] }]}
          formatY={(v) => String(Math.round(v))}
        />
      </Card>

      <Card>
        <Heading level={3}>{s.setsRepsOverTime}</Heading>
        <Segmented
          label={s.setsRepsOverTime}
          options={[{ value: 'all', label: s.overall }, ...performed.slice(0, 12).map((id) => ({ value: id, label: name(id) }))]}
          value={exerciseFilter}
          onChange={setExerciseFilter}
          wrap
        />
        {exTot ? <Small style={{ marginBottom: 8 }}>{`${name(exId!)}: ${exTot.workouts} ${s.workouts.toLowerCase()} · ${exTot.sets} ${s.sets.toLowerCase()} · ${exTot.reps} ${s.reps.toLowerCase()}`}</Small> : null}
        <Small>{`${s.sets} · ${periodLabel(period)}`}</Small>
        <BarChart title={`${s.sets}, ${periodLabel(period)}`} bars={buckets.map((b) => ({ t: b.start, value: b.sets }))} color={theme.chart[0]} labelFor={(t) => bucketLabel(t, period)} />
        <Small>{`${s.reps} · ${periodLabel(period)}`}</Small>
        <BarChart title={`${s.reps}, ${periodLabel(period)}`} bars={buckets.map((b) => ({ t: b.start, value: b.reps }))} color={theme.chart[1]} labelFor={(t) => bucketLabel(t, period)} />
      </Card>

      <Card>
        <Heading level={3}>{s.bodyweight}</Heading>
        <LineChart
          title={s.bodyweight}
          series={[{ label: s.bodyweight, points: bw.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) })), color: theme.chart[3] }]}
          formatY={(v) => String(roundForDisplay(v))}
          emptyText={s.noBodyweight}
        />
        <Heading level={3}>{s.logBodyweight}</Heading>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Field label={s.date} value={bwDate} onChangeText={setBwDate} style={{ flex: 1 }} autoCapitalize="none" />
          <Field
            testID="bodyweight-input"
            label={s.weightIn(unit)}
            value={bwText}
            onChangeText={setBwText}
            keyboardType="decimal-pad"
            inputMode="decimal"
            style={{ flex: 1 }}
            onSubmitEditing={logBodyweight}
          />
        </View>
        {bwErr ? <Small style={{ color: theme.danger, marginBottom: 8 }}>{bwErr}</Small> : null}
        <Button testID="log-bodyweight" icon="add" label={s.logBodyweight} onPress={logBodyweight} disabled={!bwText.trim()} />
        {recentBw.map((b) => (
          <ListRow
            key={b.id}
            title={formatWeight(b.weight, unit)}
            subtitle={formatDate(new Date(b.date + 'T12:00:00').getTime())}
            right={
              <IconButton
                icon="trash-outline"
                color={theme.danger}
                label={`${strings.common.delete} ${b.date}`}
                onPress={() => {
                  actions.deleteBodyweight(b.id);
                  showToast(s.bodyweightDeleted, () => actions.addBodyweight(b.date, b.weight));
                }}
              />
            }
          />
        ))}
      </Card>

      <Card>
        <Heading level={3}>{s.exerciseProgress}</Heading>
        {performed.length === 0 ? <Small>{s.noExercises}</Small> : null}
        {performed.map((id) => (
          <ListRow key={id} icon="trending-up" title={name(id)} onPress={() => router.push(`/exercise/${id}`)} />
        ))}
      </Card>
    </Screen>
  );
}
