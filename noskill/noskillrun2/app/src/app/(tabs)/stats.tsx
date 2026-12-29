import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BarChart, LineChart } from '../../components/Charts';
import { ExerciseProgress } from '../../components/ExerciseProgress';
import { RangeSelector } from '../../components/RangeSelector';
import { Banner, Body, Button, Card, Chip, Field, H2, IconButton, Muted, Row, Screen } from '../../components/ui';
import { bodyweightSeries, dateKeyToTime, durationSeries, timeToDateKey, trainedExerciseIds, volumeSeries, workoutCounts } from '../../core/stats';
import type { Bucket, Range } from '../../core/stats';
import { formatWeight, kgToUnit, parseNumber, round, unitToKg } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { useExerciseName, useNow, useUnit } from '../../lib/hooks';
import { useData } from '../../store/data';
import { space, useTheme } from '../../theme';

function bucketLabel(b: Bucket): string {
  if (b.unit === 'day') return formatDate(b.start, { weekday: 'short' });
  if (b.unit === 'week') return formatDate(b.start, { day: 'numeric', month: 'numeric' });
  if (b.unit === 'month') return formatDate(b.start, { month: 'short' });
  return String(new Date(b.start).getFullYear());
}

function ExerciseChips({ ids, value, onChange, allowAll }: { ids: string[]; value: string | null; onChange: (id: string | null) => void; allowAll?: boolean }) {
  const name = useExerciseName();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel={t('stats.chooseExercise')}>
      {allowAll ? <Chip label={t('stats.allExercises')} selected={value === null} onPress={() => onChange(null)} /> : null}
      {ids.map((id) => (
        <Chip key={id} label={name(id)} selected={value === id} onPress={() => onChange(id)} />
      ))}
    </View>
  );
}

function BodyweightSection({ range }: { range: Range }) {
  const th = useTheme();
  const unit = useUnit();
  const entries = useData((s) => s.bodyweights);
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(() => timeToDateKey(Date.now()));
  const now = useNow(60000);
  const [error, setError] = useState<string | null>(null);
  const series = useMemo(() => bodyweightSeries(entries, range, now), [entries, range, now]);
  const recent = useMemo(
    () => Object.values(entries).filter((e) => !e.deleted).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
    [entries],
  );

  const log = () => {
    const v = parseNumber(weight);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(dateKeyToTime(date)) && timeToDateKey(dateKeyToTime(date)) === date;
    if (!v || v < 20 || v > 700 || !validDate) {
      setError(t('stats.bodyweightInvalid'));
      return;
    }
    useData.getState().logBodyweight(date, unitToKg(v, unit));
    setWeight('');
    setError(null);
  };

  return (
    <Card>
      <H2>{t('stats.bodyweight')}</H2>
      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Field label={`${t('workout.weight')} (${unit})`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" inputMode="decimal" onSubmitEditing={log} testID="bodyweight-input" />
        </View>
        <View style={{ flex: 1, minWidth: 130 }}>
          <Field label={t('stats.bodyweightDate')} value={date} onChangeText={setDate} />
        </View>
        <Button title={t('stats.logBodyweight')} onPress={log} testID="bodyweight-log" />
      </Row>
      {error ? <Banner kind="error">{error}</Banner> : null}
      <LineChart label={t('stats.bodyweight')} series={[{ label: t('stats.bodyweight'), points: series.map((p) => ({ t: p.t, value: round(kgToUnit(p.value, unit), 1) })), color: th.primary }]} />
      {recent.length === 0 ? <Muted>{t('stats.bodyweightEmpty')}</Muted> : null}
      {recent.map((e) => (
        <Row key={e.id} style={{ justifyContent: 'space-between' }}>
          <Body>
            {formatDate(dateKeyToTime(e.date))}: {formatWeight(e.weightKg, unit)}
          </Body>
          <IconButton icon="trash-outline" color={th.muted} label={t('stats.deleteEntry', { date: e.date })} onPress={() => useData.getState().deleteBodyweight(e.id)} />
        </Row>
      ))}
    </Card>
  );
}

export default function Stats() {
  const th = useTheme();
  const router = useRouter();
  const sessions = useData((s) => s.sessions);
  const [range, setRange] = useState<Range>('month');
  const [volumeExercise, setVolumeExercise] = useState<string | null>(null);
  const trained = useMemo(() => trainedExerciseIds(sessions), [sessions]);
  const [progressExercise, setProgressExercise] = useState<string | null>(null);
  const selectedProgress = progressExercise ?? trained[0] ?? null;
  const now = useNow(60000);

  const counts = useMemo(() => workoutCounts(sessions, range, now), [sessions, range, now]);
  const durations = useMemo(() => durationSeries(sessions, range, now), [sessions, range, now]);
  const volume = useMemo(() => volumeSeries(sessions, range, now, volumeExercise), [sessions, range, volumeExercise, now]);
  const avg = durations.length ? Math.round(durations.reduce((a, b) => a + b.value, 0) / durations.length) : 0;

  return (
    <Screen>
      <RangeSelector value={range} onChange={setRange} />

      <Card>
        <H2>{t('stats.workouts')}</H2>
        <Body>{t('stats.workoutsTotal', { count: counts.total })}</Body>
        <BarChart label={t('stats.workouts')} bars={counts.series.map((b) => ({ label: bucketLabel(b), value: b.value }))} />
      </Card>

      <Card>
        <H2>{t('stats.duration')}</H2>
        {durations.length ? <Body>{t('stats.durationAvg', { value: `${avg} ${t('stats.minutes')}` })}</Body> : null}
        <LineChart label={t('stats.duration')} series={[{ label: `${t('stats.duration')} (${t('stats.minutes')})`, points: durations, color: th.primary }]} minY={0} />
      </Card>

      <Card>
        <H2>{t('stats.volume')}</H2>
        {trained.length ? <ExerciseChips ids={trained} value={volumeExercise} onChange={setVolumeExercise} allowAll /> : null}
        <Body>{t('stats.setsTotal', { sets: volume.totalSets, reps: volume.totalReps })}</Body>
        <Muted>{t('stats.sets')}</Muted>
        <BarChart label={t('stats.sets')} bars={volume.sets.map((b) => ({ label: bucketLabel(b), value: b.value }))} />
        <Muted>{t('stats.reps')}</Muted>
        <BarChart label={t('stats.reps')} bars={volume.reps.map((b) => ({ label: bucketLabel(b), value: b.value }))} color={th.series2} />
      </Card>

      <Card>
        {trained.length === 0 || !selectedProgress ? (
          <>
            <H2>{t('stats.progress')}</H2>
            <Muted>{t('stats.noExercises')}</Muted>
          </>
        ) : (
          <>
            <ExerciseChips ids={trained} value={selectedProgress} onChange={(id) => setProgressExercise(id)} />
            <ExerciseProgress exerciseId={selectedProgress} range={range} />
            <Button kind="secondary" title={t('stats.viewHistory')} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: selectedProgress } })} />
          </>
        )}
      </Card>

      <BodyweightSection range={range} />
    </Screen>
  );
}
