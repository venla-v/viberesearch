import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BarChart, LineChart } from '../../components/Charts';
import { useDialogs } from '../../components/Dialogs';
import { PredictionCard, WeightProgressCard } from '../../components/ProgressCharts';
import { Button, Card, Field, IconButton, Row, Screen, Segmented, Txt } from '../../components/ui';
import {
  bodyweightSeries,
  durationSeries,
  exercisesWithHistory,
  isValidDateKey,
  TIME_RANGES,
  toDateKey,
  volumeSeries,
  workoutCounts,
  type Granularity,
  type TimeRange,
} from '../../core/stats';
import { formatWeight, kgToUnit, parseNumber, unitToKg } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { exerciseName, useBodyweights, useExercises, useSettings, useStore, useWorkouts } from '../../state/store';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { useNow } from '../../hooks';

function bucketLabel(g: Granularity) {
  return (start: number) =>
    g === 'month'
      ? new Date(start).toLocaleDateString(undefined, { month: 'short' })
      : g === 'week'
        ? new Date(start).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' })
        : new Date(start).toLocaleDateString(undefined, { weekday: 'short' });
}

/** FR-23..FR-30: statistics, bodyweight and progress prediction. */
export default function Stats() {
  const th = useTheme();
  const workouts = useWorkouts();
  const { byId } = useExercises();
  const { unit } = useSettings();
  const [range, setRange] = useState<TimeRange>('month');
  const withHistory = useMemo(() => exercisesWithHistory(workouts), [workouts]);
  const [volEx, setVolEx] = useState<string>('all');
  const [progEx, setProgEx] = useState<string | null>(null);
  const progressId = progEx ?? withHistory[0] ?? null;

  const now = useNow();
  const counts = useMemo(() => workoutCounts(workouts, range, now), [workouts, range, now]);
  const durations = useMemo(() => durationSeries(workouts, range, now), [workouts, range, now]);
  const volume = useMemo(() => volumeSeries(workouts, range, now, volEx === 'all' ? null : volEx), [workouts, range, now, volEx]);
  const avgDur = durations.length ? Math.round(durations.reduce((n, p) => n + p.value, 0) / durations.length) : 0;

  const exerciseOptions = withHistory.slice(0, 12).map((id) => ({ value: id, label: exerciseName(byId, id) }));

  return (
    <Screen>
      <Segmented label={t('stats.title')} value={range} onChange={setRange} options={TIME_RANGES.map((r) => ({ value: r, label: t(`stats.range.${r}`) }))} />

      <Card>
        <Txt variant="h3">{t('stats.workouts')}</Txt>
        <Txt variant="muted" style={{ marginBottom: 6 }}>{t('stats.workoutsTotal', { n: counts.total })}</Txt>
        <BarChart
          bars={counts.buckets}
          formatLabel={bucketLabel(counts.granularity)}
          summary={`${t('stats.workouts')}: ${t('stats.workoutsTotal', { n: counts.total })}`}
        />
      </Card>

      <Card>
        <Txt variant="h3">{t('stats.durations')}</Txt>
        {durations.length ? <Txt variant="muted" style={{ marginBottom: 6 }}>{t('stats.avgDuration', { n: avgDur })}</Txt> : null}
        <LineChart
          series={[{ label: t('stats.durations'), colorIndex: 0, points: durations }]}
          summary={`${t('stats.durations')}: ${durations.length} workouts, ${t('stats.avgDuration', { n: avgDur })}`}
        />
      </Card>

      <Card>
        <Txt variant="h3">{t('stats.volume')}</Txt>
        <Txt variant="muted" style={{ marginBottom: 6 }}>{t('stats.volumeTotal', { sets: volume.totalSets, reps: volume.totalReps })}</Txt>
        <Segmented label={t('stats.exerciseFilter')} value={volEx} onChange={setVolEx} options={[{ value: 'all', label: t('stats.allExercises') }, ...exerciseOptions]} />
        <Txt variant="label">{t('common.sets')}</Txt>
        <BarChart bars={volume.sets} formatLabel={bucketLabel(volume.granularity)} summary={`${t('common.sets')}: ${volume.totalSets}`} />
        <Txt variant="label">{t('common.reps')}</Txt>
        <BarChart bars={volume.reps} formatLabel={bucketLabel(volume.granularity)} colorIndex={1} summary={`${t('common.reps')}: ${volume.totalReps}`} />
      </Card>

      <Txt variant="h2" style={{ marginTop: 8 }}>
        {t('stats.progress')}
      </Txt>
      {progressId ? (
        <>
          <Segmented label={t('stats.exerciseFilter')} value={progressId} onChange={setProgEx} options={exerciseOptions} />
          <WeightProgressCard workouts={workouts} exerciseId={progressId} exerciseName={exerciseName(byId, progressId)} range={range} unit={unit} />
          <PredictionCard workouts={workouts} exerciseId={progressId} exerciseName={exerciseName(byId, progressId)} unit={unit} />
        </>
      ) : (
        <Card>
          <Txt variant="muted">{t('stats.chooseExercise')}</Txt>
        </Card>
      )}

      <Txt variant="h2" style={{ marginTop: 8 }}>
        {t('stats.bodyweight')}
      </Txt>
      <BodyweightSection range={range} />
      <View style={{ height: 8, backgroundColor: th.bg }} />
    </Screen>
  );
}

/** FR-26: log bodyweight with a date and see it over time. */
function BodyweightSection({ range }: { range: TimeRange }) {
  const th = useTheme();
  const { unit } = useSettings();
  const entries = useBodyweights();
  const addBodyweight = useStore((s) => s.addBodyweight);
  const remove = useStore((s) => s.remove);
  const { confirm } = useDialogs();
  const [date, setDate] = useState(() => toDateKey(Date.now()));
  const [weight, setWeight] = useState(entries[0] ? String(Math.round(kgToUnit(entries[0].weightKg, unit) * 10) / 10) : '');
  const [errors, setErrors] = useState<{ date?: string; weight?: string }>({});
  const now = useNow();
  const series = useMemo(() => bodyweightSeries(entries, range, now), [entries, range, now]);

  const save = () => {
    const w = parseNumber(weight);
    const e: typeof errors = {};
    if (!isValidDateKey(date)) e.date = t('stats.invalidDate');
    if (w == null || w <= 0 || w > 1000) e.weight = t('stats.invalidWeight');
    setErrors(e);
    if (e.date || e.weight) return;
    addBodyweight(date, unitToKg(w!, unit));
  };

  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={t('stats.date')} value={date} onChangeText={setDate} error={errors.date} style={{ flex: 1 }} />
        <Field label={`${t('stats.bodyweight')} (${unit})`} value={weight} onChangeText={setWeight} error={errors.weight} keyboardType="decimal-pad" inputMode="decimal" style={{ flex: 1 }} />
      </Row>
      <Button title={t('stats.logBodyweight')} onPress={save} style={{ marginBottom: 12 }} />
      <LineChart
        series={[{ label: t('stats.bodyweight'), colorIndex: 2, points: series.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) })) }]}
        formatValue={(v) => formatWeight(v, 'kg', false)}
        summary={
          series.length
            ? `${t('stats.bodyweight')}: ${series.length} entries, latest ${formatWeight(series[series.length - 1].value, unit)}`
            : t('common.noData')
        }
      />
      {entries.length ? (
        <>
          <Txt variant="label" style={{ marginTop: 8 }}>{t('stats.entries')}</Txt>
          {entries.slice(0, 10).map((e) => (
            <Row key={e.id} style={{ justifyContent: 'space-between', borderBottomWidth: 1, borderColor: th.border }}>
              <Txt>
                {formatDate(new Date(e.date + 'T12:00:00').getTime())}: {formatWeight(e.weightKg, unit)}
              </Txt>
              <IconButton
                label={t('stats.deleteEntry', { date: e.date })}
                onPress={async () => {
                  if (await confirm({ title: t('stats.deleteEntry', { date: e.date }), confirmLabel: t('common.delete'), destructive: true })) remove('bodyweights', e.id);
                }}
              >
                <Ionicons name="trash-outline" size={20} color={th.danger} />
              </IconButton>
            </Row>
          ))}
        </>
      ) : null}
    </Card>
  );
}
