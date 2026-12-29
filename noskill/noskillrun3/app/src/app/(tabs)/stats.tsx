// Statistics and progress prediction (FR-23..FR-30). All values are computed
// on the device from stored workouts (TR-5), so this works offline.

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BarChart, LineChart, type Bar, type LineSeries } from '../../components/Charts';
import { useDialog } from '../../components/Dialog';
import { Banner, Button, Card, Chip, Field, IconButton, Row, Screen, Segmented, T } from '../../components/ui';
import { DAY_MS, toDateKey, fromDateKey } from '../../core/dates';
import { findExercise } from '../../core/exerciseLibrary';
import { defaultPredictor, type PredictionResult } from '../../core/prediction';
import {
  bodyweightSeries,
  earliestWorkout,
  exerciseProgress,
  exercisesWithProgress,
  filterPointsToRange,
  rangeStart,
  setsAndReps,
  TIME_RANGES,
  totalsInRange,
  workoutCounts,
  workoutDurations,
  type BucketSize,
  type TimeRange,
} from '../../core/stats';
import type { WeightUnit } from '../../core/types';
import { formatWeight, kgToUnit, parseNumberInput, roundTo, unitToKg } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { logBodyweight, removeBodyweight } from '../../store/actions';
import { useAppState } from '../../store/store';
import { spacing, useTheme } from '../../theme/theme';
import { useNow } from '../../hooks/useNow';

const HORIZON_DAYS = 56;

function bucketLabel(start: number, size: BucketSize): { short: string; long: string } {
  switch (size) {
    case 'day':
      return {
        short: formatDate(start, { weekday: 'short' }),
        long: formatDate(start, { weekday: 'long', day: 'numeric', month: 'short' }),
      };
    case 'week':
      return { short: formatDate(start, { day: 'numeric', month: 'numeric' }), long: `${formatDate(start)} –` };
    case 'month':
      return {
        short: formatDate(start, { month: 'short' }),
        long: formatDate(start, { month: 'long', year: 'numeric' }),
      };
    case 'year':
      return { short: formatDate(start, { year: 'numeric' }), long: formatDate(start, { year: 'numeric' }) };
  }
}

export default function Stats() {
  const workouts = useAppState((d) => d.workouts);
  const custom = useAppState((d) => d.exercises);
  const unit = useAppState((d) => d.settings.unit);
  const [range, setRange] = useState<TimeRange>('month');
  const [volumeExercise, setVolumeExercise] = useState<string | null>(null);
  const [progressExercise, setProgressExercise] = useState<string | null>(null);
  // Stats don't need a live clock; refresh once a minute.
  const now = useNow(60000);

  const exerciseIds = useMemo(() => exercisesWithProgress(workouts), [workouts]);
  const selectedProgress = progressExercise ?? exerciseIds[0] ?? null;
  const nameOf = (id: string) => findExercise(custom, id)?.name ?? t('common.unknownExercise');

  const totals = useMemo(() => totalsInRange(workouts, range, now), [workouts, range, now]);
  const counts = useMemo<Bar[]>(
    () =>
      workoutCounts(workouts, range, now).map((b) => {
        const l = bucketLabel(b.start, b.size);
        return { label: l.short, longLabel: l.long, value: b.value };
      }),
    [workouts, range, now],
  );
  const durations = useMemo(() => workoutDurations(workouts, range, now), [workouts, range, now]);
  const volume = useMemo<Bar[]>(
    () =>
      setsAndReps(workouts, range, now, volumeExercise).map((b) => {
        const l = bucketLabel(b.start, b.size);
        return { label: l.short, longLabel: l.long, value: b.sets, value2: b.reps };
      }),
    [workouts, range, now, volumeExercise],
  );
  const domain = { from: rangeStart(range, now, earliestWorkout(workouts)), to: now };
  const avgDuration = durations.length ? Math.round(durations.reduce((n, p) => n + p.value, 0) / durations.length) : 0;

  return (
    <Screen>
      <T variant="label">{t('stats.range')}</T>
      <Segmented
        label={t('stats.range')}
        value={range}
        onChange={setRange}
        options={TIME_RANGES.map((r) => ({ value: r, label: t(`stats.ranges.${r}`) }))}
      />
      <T variant="muted">{t('stats.totals', { workouts: totals.workouts, sets: totals.sets, reps: totals.reps })}</T>

      <Card>
        <T variant="heading">{t('stats.workoutsCount')}</T>
        <BarChart title={t('stats.workoutsCount')} bars={counts} />
      </Card>

      <Card>
        <T variant="heading">{t('stats.durations')}</T>
        {durations.length ? <T variant="small">{t('stats.average', { value: avgDuration })}</T> : null}
        <LineChart
          title={t('stats.durations')}
          series={[{ label: t('stats.durations'), points: durations, marker: 'circle' }]}
          yFormat={(v) => `${Math.round(v)} ${t('stats.minutes')}`}
          domain={domain}
        />
      </Card>

      <Card>
        <T variant="heading">{t('stats.setsReps')}</T>
        <ExercisePicker
          ids={exerciseIds}
          selected={volumeExercise}
          onSelect={setVolumeExercise}
          nameOf={nameOf}
          allowAll
        />
        <BarChart title={t('stats.setsReps')} bars={volume} seriesLabels={[t('stats.sets'), t('stats.reps')]} />
      </Card>

      <ProgressSection
        exerciseIds={exerciseIds}
        selected={selectedProgress}
        onSelect={setProgressExercise}
        nameOf={nameOf}
        range={range}
        now={now}
        unit={unit}
      />

      <BodyweightSection range={range} now={now} unit={unit} />
    </Screen>
  );
}

function ExercisePicker({
  ids,
  selected,
  onSelect,
  nameOf,
  allowAll,
}: {
  ids: string[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  nameOf: (id: string) => string;
  allowAll?: boolean;
}) {
  if (!ids.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator
      contentContainerStyle={styles.chips}
      accessibilityLabel={t('stats.chooseExercise')}
    >
      {allowAll ? (
        <Chip label={t('stats.allExercises')} selected={selected === null} onPress={() => onSelect(null)} />
      ) : null}
      {ids.map((id) => (
        <Chip key={id} label={nameOf(id)} selected={selected === id} onPress={() => onSelect(id)} />
      ))}
    </ScrollView>
  );
}

function ProgressSection({
  exerciseIds,
  selected,
  onSelect,
  nameOf,
  range,
  now,
  unit,
}: {
  exerciseIds: string[];
  selected: string | null;
  onSelect: (id: string) => void;
  nameOf: (id: string) => string;
  range: TimeRange;
  now: number;
  unit: WeightUnit;
}) {
  const workouts = useAppState((d) => d.workouts);
  const progress = useMemo(() => (selected ? exerciseProgress(workouts, selected) : []), [workouts, selected]);
  const inRange = filterPointsToRange(progress, range, now);
  const { predE1rm, predTop } = useMemo(() => {
    const e1rmPts = progress.filter((p) => p.e1rm !== null).map((p) => ({ t: p.t, value: p.e1rm as number }));
    const topPts = progress.map((p) => ({ t: p.t, value: p.topSet }));
    const opts = { now, horizonDays: HORIZON_DAYS };
    return { predE1rm: defaultPredictor.predict(e1rmPts, opts), predTop: defaultPredictor.predict(topPts, opts) };
  }, [progress, now]);
  const conv = (p: { t: number; value: number }) => ({ t: p.t, value: kgToUnit(p.value, unit) });
  const yFmt = (v: number) => `${roundTo(v, 1)}`;
  const from = rangeStart(range, now, progress[0]?.t ?? null);

  const historySeries: LineSeries[] = [
    {
      label: t('stats.e1rm'),
      points: inRange.filter((p) => p.e1rm !== null).map((p) => conv({ t: p.t, value: p.e1rm as number })),
      marker: 'circle',
      color: 0,
    },
    {
      label: t('stats.topSet'),
      points: inRange.map((p) => conv({ t: p.t, value: p.topSet })),
      marker: 'square',
      color: 1,
    },
  ];

  return (
    <>
      <Card>
        <T variant="heading">{`${t('stats.progress')} (${unit})`}</T>
        {exerciseIds.length === 0 ? (
          <T variant="muted">{t('stats.noProgress')}</T>
        ) : (
          <>
            <ExercisePicker
              ids={exerciseIds}
              selected={selected}
              onSelect={(id) => id && onSelect(id)}
              nameOf={nameOf}
            />
            <LineChart
              title={`${t('stats.progress')}: ${selected ? nameOf(selected) : ''}`}
              series={historySeries}
              yFormat={yFmt}
              domain={{ from, to: now }}
            />
          </>
        )}
      </Card>

      {selected ? (
        <Card>
          <T variant="heading">{`${t('stats.prediction')} – ${t('common.estimate')} (${unit})`}</T>
          <T variant="small">{nameOf(selected)}</T>
          <PredictionBody
            e1rm={predE1rm}
            top={predTop}
            historySeries={historySeries}
            from={from}
            now={now}
            unit={unit}
            conv={conv}
            yFmt={yFmt}
          />
        </Card>
      ) : null}
    </>
  );
}

function PredictionBody({
  e1rm,
  top,
  historySeries,
  from,
  now,
  unit,
  conv,
  yFmt,
}: {
  e1rm: PredictionResult;
  top: PredictionResult;
  historySeries: LineSeries[];
  from: number;
  now: number;
  unit: WeightUnit;
  conv: (p: { t: number; value: number }) => { t: number; value: number };
  yFmt: (v: number) => string;
}) {
  // FR-29: shown only with enough data. Both metrics come from the same sessions.
  const gate = !e1rm.eligible ? e1rm : !top.eligible ? top : null;
  if (gate) {
    const msg =
      gate.reason === 'notEnoughSessions'
        ? t('stats.predictionNeedSessions', { count: gate.sessionsNeeded ?? 1 })
        : gate.reason === 'notEnoughTime'
          ? t('stats.predictionNeedTime', { days: gate.daysNeeded ?? 1 })
          : t('stats.predictionStale');
    return <T variant="muted">{msg}</T>;
  }
  const kgFmt = (kg: number) => formatWeight(kg, unit);
  const signed = (kg: number) => `${kg >= 0 ? '+' : '−'}${kgFmt(Math.abs(kg))}`;
  const lastE1 = e1rm.projection[e1rm.projection.length - 1]?.value ?? 0;
  const lastTop = top.projection[top.projection.length - 1]?.value ?? 0;
  const r2 = Math.min(e1rm.r2, top.r2);
  const quality = r2 >= 0.7 ? t('stats.fitGood') : r2 >= 0.4 ? t('stats.fitFair') : t('stats.fitPoor');
  const series: LineSeries[] = [
    ...historySeries,
    {
      label: `${t('stats.e1rm')} – ${t('common.estimate')}`,
      points: e1rm.projection.map(conv),
      dashed: true,
      marker: 'none',
      color: 0,
    },
    {
      label: `${t('stats.topSet')} – ${t('common.estimate')}`,
      points: top.projection.map(conv),
      dashed: true,
      marker: 'none',
      color: 1,
    },
  ];
  return (
    <View style={styles.gap}>
      <Banner
        tone="warning"
        text={t('stats.predictionEstimate', { sessions: e1rm.sessionsUsed, weeks: HORIZON_DAYS / 7 })}
      />
      <LineChart
        title={t('stats.prediction')}
        series={series}
        yFormat={yFmt}
        domain={{ from, to: now + HORIZON_DAYS * DAY_MS }}
      />
      <T>{t('stats.predictionIn', { weeks: HORIZON_DAYS / 7, e1rm: kgFmt(lastE1), top: kgFmt(lastTop) })}</T>
      <T variant="small">
        {t('stats.predictionTrend', { e1rm: signed(e1rm.slopePer30Days), top: signed(top.slopePer30Days) })}
      </T>
      <T variant="small">{t('stats.predictionFit', { quality })}</T>
    </View>
  );
}

function BodyweightSection({ range, now, unit }: { range: TimeRange; now: number; unit: WeightUnit }) {
  const entries = useAppState((d) => d.bodyweight);
  const dialog = useDialog();
  const c = useTheme();
  const [date, setDate] = useState(() => toDateKey(Date.now()));
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const series = useMemo(() => bodyweightSeries(entries), [entries]);
  const inRange = filterPointsToRange(series, range, now);
  const recent = useMemo(
    () =>
      Object.values(entries)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 10),
    [entries],
  );

  function save() {
    const v = parseNumberInput(value);
    if (fromDateKey(date) === null || v === null || v <= 0 || v > 1000) {
      setError(t('stats.invalidBodyweight'));
      return;
    }
    logBodyweight(date, unitToKg(v, unit));
    setValue('');
    setError(null);
  }

  return (
    <Card>
      <T variant="heading">{`${t('stats.bodyweight')} (${unit})`}</T>
      <LineChart
        title={t('stats.bodyweight')}
        series={[
          {
            label: t('stats.bodyweight'),
            points: inRange.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) })),
            marker: 'circle',
            color: 0,
          },
        ]}
        yFormat={(v) => `${roundTo(v, 1)}`}
        domain={{ from: rangeStart(range, now, series[0]?.t ?? null), to: now }}
      />
      <T variant="label">{t('stats.logBodyweight')}</T>
      <Row style={styles.bwRow}>
        <View style={styles.flex}>
          <Field label={t('stats.bodyweightDate')} value={date} onChangeText={setDate} />
        </View>
        <View style={styles.flex}>
          <Field
            label={t('stats.bodyweightValue', { unit })}
            value={value}
            onChangeText={setValue}
            keyboardType="decimal-pad"
            inputMode="decimal"
            onSubmitEditing={save}
            testID="bodyweight-input"
          />
        </View>
      </Row>
      {error ? (
        <T variant="small" color={c.danger} accessibilityRole="alert">
          {error}
        </T>
      ) : null}
      <Button label={t('stats.logBodyweight')} onPress={save} testID="bodyweight-save" />
      {recent.length ? <T variant="label">{t('stats.bodyweightEntries')}</T> : null}
      {recent.map((e) => (
        <Row key={e.id} style={styles.entry}>
          <T style={styles.flex}>{`${formatDate(fromDateKey(e.date) ?? 0)}: ${formatWeight(e.weight, unit)}`}</T>
          <IconButton
            icon="trash"
            color={c.danger}
            label={t('stats.deleteEntry', { date: e.date })}
            onPress={async () => {
              const ok = await dialog.confirm({
                title: t('stats.deleteEntry', { date: e.date }),
                confirmLabel: t('common.delete'),
                destructive: true,
              });
              if (ok) removeBodyweight(e.id);
            }}
          />
        </Row>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  bwRow: { alignItems: 'flex-start' },
  entry: { justifyContent: 'space-between' },
});
