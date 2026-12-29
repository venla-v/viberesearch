import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BarChart, LineChart } from '@/components/charts';
import { Button, Card, Chip, ChipRow, Field, IconButton, Screen, Segmented, T } from '@/components/ui';
import { ExerciseProgress } from '@/components/ExerciseProgress';
import { useDataStore, useSettings } from '@/state/dataStore';
import {
  bodyweightSeries,
  bucketUnitFor,
  durationSeries,
  loggedExerciseIds,
  setsAndReps,
  TIME_RANGES,
  timeToDateKey,
  workoutCounts,
  type TimeRange,
} from '@/core/stats';
import { findExercise } from '@/core/exerciseLibrary';
import { formatWeight, fromDisplay, parseNumber } from '@/core/units';
import { newId } from '@/core/id';
import type { BodyweightEntry, ID } from '@/core/types';
import { confirm } from '@/lib/dialogs';
import { fmt, s } from '@/i18n';
import { useTheme } from '@/theme';

/** FR-23..FR-30. */
export default function Stats() {
  const t = useTheme();
  const sessions = useDataStore((st) => st.data.sessions);
  const custom = useDataStore((st) => st.data.exercises);
  const bodyweights = useDataStore((st) => st.data.bodyweights);
  const put = useDataStore((st) => st.put);
  const remove = useDataStore((st) => st.remove);
  const { unit } = useSettings();
  const [range, setRange] = useState<TimeRange>('month');
  const [setsExercise, setSetsExercise] = useState<ID | null>(null);
  const exerciseIds = useMemo(() => loggedExerciseIds(sessions), [sessions]);
  const [progressExercise, setProgressExercise] = useState<ID | null>(null);
  const progressId = progressExercise ?? exerciseIds[0] ?? null;

  // Reference time for ranges, fixed per mount (statistics do not need to tick live).
  const [now] = useState(() => Date.now());
  const counts = useMemo(() => workoutCounts(sessions, range, now), [sessions, range, now]);
  const durations = useMemo(() => durationSeries(sessions, range, now), [sessions, range, now]);
  const sr = useMemo(() => setsAndReps(sessions, range, now, setsExercise), [sessions, range, setsExercise, now]);
  const bw = useMemo(() => bodyweightSeries(bodyweights, range, now), [bodyweights, range, now]);

  const unitB = bucketUnitFor(range);
  const bucketLabel = (start: number) =>
    new Date(start).toLocaleDateString(
      undefined,
      unitB === 'day' ? { weekday: 'short', day: 'numeric' } : unitB === 'week' ? { day: 'numeric', month: 'short' } : { month: 'short', year: '2-digit' },
    );
  const exName = (id: ID) => findExercise(custom, id)?.name ?? s.common.unknownExercise;

  // Bodyweight form (FR-26)
  const [bwDate, setBwDate] = useState(timeToDateKey(now));
  const [bwValue, setBwValue] = useState('');
  const [bwError, setBwError] = useState<string | null>(null);
  const addBodyweight = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bwDate) || isNaN(new Date(bwDate).getTime())) return setBwError(s.stats.invalidDate);
    const v = parseNumber(bwValue);
    if (!v) return setBwError(s.stats.invalidWeight);
    const ts = Date.now();
    const entry: BodyweightEntry = { id: newId(), date: bwDate, weightKg: fromDisplay(v, unit), createdAt: ts, updatedAt: ts };
    put('bodyweights', entry);
    setBwValue('');
    setBwError(null);
  };
  const bwEntries = Object.values(bodyweights)
    .filter((b) => !b.deleted)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);

  return (
    <Screen>
      <Segmented label={s.stats.range} value={range} onChange={setRange} options={TIME_RANGES.map((r) => ({ value: r, label: s.stats.ranges[r] }))} />

      <Card>
        <T kind="heading">{s.stats.workouts}</T>
        <T style={{ fontSize: 28, fontWeight: '800' }}>{counts.total}</T>
        <T kind="muted">{fmt(s.stats.workoutsTotal, { n: counts.total })}</T>
        <BarChart
          buckets={counts.buckets}
          color={t.series1}
          format={(v) => String(v)}
          bucketLabel={bucketLabel}
          label={s.stats.workouts}
          summary={`${s.stats.workouts}: ${fmt(s.stats.workoutsTotal, { n: counts.total })}`}
        />
      </Card>

      <Card>
        <T kind="heading">{s.stats.duration}</T>
        {durations.points.length === 0 ? (
          <T kind="muted">{s.stats.noData}</T>
        ) : (
          <>
            <T kind="muted">{fmt(s.stats.durationAvg, { min: Math.round(durations.averageMinutes) })}</T>
            <LineChart
              format={(v) => `${Math.round(v)} ${s.stats.minutes}`}
              summary={`${s.stats.duration}: ${durations.points.length} workouts, ${fmt(s.stats.durationAvg, { min: Math.round(durations.averageMinutes) })}`}
              series={[{ key: 'd', label: s.stats.duration, color: t.series1, points: durations.points.map((p) => ({ t: p.t, value: p.minutes })) }]}
            />
          </>
        )}
      </Card>

      <Card>
        <T kind="heading">{s.stats.setsReps}</T>
        <ChipRow>
          <Chip label={s.stats.allExercises} selected={setsExercise === null} onPress={() => setSetsExercise(null)} />
          {exerciseIds.map((id) => (
            <Chip key={id} label={exName(id)} selected={setsExercise === id} onPress={() => setSetsExercise(id)} />
          ))}
        </ChipRow>
        <T kind="muted">{fmt(s.stats.setsRepsTotal, { ...sr.totals })}</T>
        <T style={{ fontWeight: '700' }}>{s.stats.sets}</T>
        <BarChart
          buckets={sr.buckets.map((b) => ({ start: b.start, value: b.value.sets }))}
          color={t.series1}
          format={(v) => String(v)}
          bucketLabel={bucketLabel}
          label={s.stats.sets}
          summary={`${s.stats.sets}: ${sr.totals.sets}`}
        />
        <T style={{ fontWeight: '700' }}>{s.stats.reps}</T>
        <BarChart
          buckets={sr.buckets.map((b) => ({ start: b.start, value: b.value.reps }))}
          color={t.series2}
          format={(v) => String(v)}
          bucketLabel={bucketLabel}
          label={s.stats.reps}
          summary={`${s.stats.reps}: ${sr.totals.reps}`}
        />
      </Card>

      <Card>
        <T kind="heading">{s.stats.bodyweight}</T>
        {bw.length === 0 ? (
          <T kind="muted">{s.stats.noData}</T>
        ) : (
          <LineChart
            format={(v) => formatWeight(v, unit)}
            summary={`${s.stats.bodyweight}: ${bw.length} entries, latest ${formatWeight(bw[bw.length - 1].value, unit)}`}
            series={[{ key: 'bw', label: s.stats.bodyweight, color: t.series1, points: bw }]}
          />
        )}
        <T kind="label">{s.stats.logBodyweight}</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 130 }}>
            <Field accessibilityLabel={s.common.date} placeholder={s.stats.datePlaceholder} value={bwDate} onChangeText={setBwDate} />
          </View>
          <View style={{ flex: 1, minWidth: 110 }}>
            <Field
              accessibilityLabel={fmt(s.stats.bodyweightPlaceholder, { unit })}
              placeholder={fmt(s.stats.bodyweightPlaceholder, { unit })}
              value={bwValue}
              onChangeText={setBwValue}
              keyboardType="decimal-pad"
              inputMode="decimal"
              onSubmitEditing={addBodyweight}
            />
          </View>
          <Button title={s.common.add} icon="add" onPress={addBodyweight} />
        </View>
        {bwError ? <T style={{ color: t.danger }}>{bwError}</T> : null}
        {bwEntries.slice(0, 8).map((b) => (
          <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T style={{ flex: 1 }}>{b.date}</T>
            <T style={{ fontWeight: '700' }}>{formatWeight(b.weightKg, unit)}</T>
            <IconButton
              icon="trash-outline"
              color={t.danger}
              label={`${s.common.delete} ${b.date}`}
              onPress={async () => {
                if (await confirm(s.stats.deleteEntryTitle, `${b.date}: ${formatWeight(b.weightKg, unit)}`, s.common.delete)) remove('bodyweights', b.id);
              }}
            />
          </View>
        ))}
      </Card>

      <T kind="heading">{s.stats.exerciseProgress}</T>
      {progressId ? (
        <>
          <ChipRow>
            {exerciseIds.map((id) => (
              <Chip key={id} label={exName(id)} selected={progressId === id} onPress={() => setProgressExercise(id)} />
            ))}
          </ChipRow>
          <ExerciseProgress sessions={sessions} exerciseId={progressId} range={range} unit={unit} />
        </>
      ) : (
        <Card>
          <T kind="muted">{s.stats.noExercises}</T>
        </Card>
      )}
    </Screen>
  );
}
