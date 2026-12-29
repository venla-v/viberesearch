import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useNow } from '../../lib/useNow';
import { ScrollView, Text, View } from 'react-native';
import { BarChart, LineChart, type Series } from '../../components/charts';
import { confirmDestructive } from '../../components/Dialog';
import { ExercisePicker } from '../../components/ExercisePicker';
import { useTheme } from '../../components/theme';
import { Badge, Button, Card, Chip, ErrorText, Field, H2, IconButton, Notice, P, Row, Screen, Segmented } from '../../components/ui';
import { finishedSessions } from '../../core/history';
import { defaultPredictor, type PredictionResult } from '../../core/prediction';
import {
  activityBuckets,
  bodyweightSeries,
  durationSeries,
  exerciseProgress,
  exercisesWithProgress,
  filterPointsByRange,
  isValidLocalDate,
  parseLocalDate,
  TIME_RANGES,
  toLocalDateString,
  totals,
  type Bucket,
  type Point,
  type TimeRange,
} from '../../core/stats';
import type { ID, WeightUnit } from '../../core/types';
import { formatWeight, kgToUnit, parseDecimal, roundTo, unitToKg } from '../../core/units';
import { formatDuration } from '../../core/workout';
import { formatMonth, formatShortDate, t } from '../../i18n';
import { deleteBodyweight, logBodyweight, useExercises, useStore } from '../../state/store';

const bucketLabel = (b: Bucket) => (b === 'month' ? formatMonth : formatShortDate);

function Tile({ label, value }: { label: string; value: string }) {
  const th = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ flexGrow: 1, flexBasis: '45%', borderWidth: 1, borderColor: th.border, borderRadius: 12, padding: 12, margin: 4, backgroundColor: th.card }}
    >
      <Text style={{ color: th.textMuted, fontSize: 14, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: th.text, fontSize: 24, fontWeight: '800' }}>{value}</Text>
    </View>
  );
}

function ExerciseChooser({
  options,
  value,
  onChange,
  allowAll,
}: {
  options: ID[];
  value: ID | null;
  onChange: (id: ID | null) => void;
  allowAll?: boolean;
}) {
  const { byId } = useExercises();
  const [open, setOpen] = useState(false);
  const shown = value && !options.slice(0, 6).includes(value) ? [value, ...options.slice(0, 5)] : options.slice(0, 6);
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 8 }}>
        {allowAll && <Chip label={t('stats.allExercises')} selected={value == null} onPress={() => onChange(null)} />}
        {shown.map((id) => (
          <Chip key={id} label={byId.get(id)?.name ?? t('common.unknownExercise')} selected={value === id} onPress={() => onChange(id)} />
        ))}
        <Chip label={`${t('stats.chooseExercise')}…`} onPress={() => setOpen(true)} />
      </ScrollView>
      <ExercisePicker
        visible={open}
        onClose={() => setOpen(false)}
        onSelect={(ids) => {
          setOpen(false);
          if (ids[0]) onChange(ids[0]);
        }}
      />
    </>
  );
}

function toUnit(points: Point[], unit: WeightUnit): Point[] {
  return points.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) }));
}

function PredictionText({ label, result, unit }: { label: string; result: PredictionResult; unit: WeightUnit }) {
  if (result.status !== 'ok') return null;
  const last = result.projected[result.projected.length - 1];
  const slope = kgToUnit(result.slopePerWeek, unit);
  return (
    <P style={{ marginTop: 4 }}>
      {t('stats.predictionSummary', {
        series: label,
        slope: `${slope >= 0 ? '+' : ''}${roundTo(slope, 2)} ${unit}`,
        value: formatWeight(last.value, unit),
      })}{' '}
      {t('stats.fitQuality', { r2: roundTo(result.r2, 2) })}
    </P>
  );
}

function insufficientText(r: PredictionResult): string {
  if (r.status === 'ok') return '';
  if (r.needSessions > 0 && r.needDays > 0) return t('stats.predictionNeedMore', { sessions: r.needSessions, days: r.needDays });
  if (r.needSessions > 0) return t('stats.predictionNeedSessions', { sessions: r.needSessions });
  return t('stats.predictionNeedDays', { days: r.needDays });
}

function BodyweightCard({ range, now, unit }: { range: TimeRange; now: number; unit: WeightUnit }) {
  const th = useTheme();
  const entries = useStore((s) => s.bodyweight);
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(() => toLocalDateString(Date.now()));
  const [error, setError] = useState<string | null>(null);
  const series = useMemo(() => toUnit(bodyweightSeries(entries, range, now), unit), [entries, range, now, unit]);
  const recent = useMemo(
    () => entries.filter((e) => !e.deleted).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
    [entries],
  );

  const submit = () => {
    const w = parseDecimal(weight);
    if (w == null || w <= 0 || w > 700 || !isValidLocalDate(date) || parseLocalDate(date) > Date.now()) {
      return setError(t('stats.bodyweightInvalid'));
    }
    logBodyweight(date, unitToKg(w, unit));
    setWeight('');
    setError(null);
  };

  return (
    <Card>
      <H2>{t('stats.bodyweightTitle')}</H2>
      <LineChart title={t('stats.bodyweightTitle')} series={[{ label: t('stats.bodyweightTitle'), points: series, color: th.chart.a }]} formatY={(v) => `${roundTo(v, 1)}`} />
      <Row style={{ alignItems: 'flex-start', marginTop: 8 }}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Field label={t('stats.bodyweight', { unit })} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" inputMode="decimal" testID="bw-weight" />
        </View>
        <View style={{ flex: 1.3 }}>
          <Field label={t('stats.bodyweightDate')} value={date} onChangeText={setDate} autoCorrect={false} maxLength={10} />
        </View>
      </Row>
      {error && <ErrorText>{error}</ErrorText>}
      <Button icon="add" label={t('stats.logBodyweight')} onPress={submit} testID="bw-save" />
      {recent.length > 0 && <P style={{ fontWeight: '700', marginTop: 8 }}>{t('stats.recentEntries')}</P>}
      {recent.map((e) => (
        <Row key={e.id}>
          <P style={{ flex: 1 }}>
            {e.date}: {formatWeight(e.weightKg, unit)}
          </P>
          <IconButton
            icon="trash-outline"
            color={th.danger}
            label={t('stats.deleteEntry', { date: e.date })}
            onPress={async () => {
              if (await confirmDestructive(t('stats.deleteEntry', { date: e.date }), `${e.date}: ${formatWeight(e.weightKg, unit)}`, t('common.delete'))) {
                deleteBodyweight(e.id);
              }
            }}
          />
        </Row>
      ))}
    </Card>
  );
}

export default function Stats() {
  const th = useTheme();
  const params = useLocalSearchParams<{ exercise?: string }>();
  const sessions = useStore((s) => s.sessions);
  const unit = useStore((s) => s.settings.unit);
  const { byId } = useExercises();
  const [range, setRange] = useState<TimeRange>('month');
  const [volumeExercise, setVolumeExercise] = useState<ID | null>(null);
  const [volumeMetric, setVolumeMetric] = useState<'sets' | 'reps'>('sets');
  const weighted = useMemo(() => exercisesWithProgress(sessions), [sessions]);
  const usedExercises = useMemo(() => {
    const counts = new Map<ID, number>();
    for (const s of finishedSessions(sessions)) for (const e of s.exercises) counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [sessions]);
  const [progressExercise, setProgressExercise] = useState<ID | null>(params.exercise ?? null);
  // Opening stats from an exercise's history selects that exercise.
  const [seenParam, setSeenParam] = useState(params.exercise);
  if (params.exercise !== seenParam) {
    setSeenParam(params.exercise);
    if (params.exercise) setProgressExercise(params.exercise);
  }
  const selectedProgress = progressExercise ?? weighted[0] ?? null;

  const tick = useNow(60_000);
  // Stats stay mounted in their tab; include workouts saved since the last tick.
  const now = useMemo(() => sessions.reduce((m, s) => Math.max(m, s.endedAt ?? 0, s.updatedAt), tick), [sessions, tick]);

  const overall = useMemo(() => totals(sessions, range, now), [sessions, range, now]);
  const activity = useMemo(() => activityBuckets(sessions, range, now), [sessions, range, now]);
  const volume = useMemo(() => activityBuckets(sessions, range, now, volumeExercise ?? undefined), [sessions, range, now, volumeExercise]);
  const volumeTotals = useMemo(() => totals(sessions, range, now, volumeExercise ?? undefined), [sessions, range, now, volumeExercise]);
  const durations = useMemo(() => durationSeries(sessions, range, now), [sessions, range, now]);

  const progress = useMemo(() => (selectedProgress ? exerciseProgress(sessions, selectedProgress) : []), [sessions, selectedProgress]);
  const topPoints = useMemo(() => progress.map((p) => ({ t: p.t, value: p.topSetKg })), [progress]);
  const e1rmPoints = useMemo(() => progress.filter((p) => p.e1rmKg != null).map((p) => ({ t: p.t, value: p.e1rmKg! })), [progress]);
  // The prediction uses all history; only the display is limited to the chosen range.
  const topPrediction = useMemo(() => defaultPredictor.predict(topPoints, now), [topPoints, now]);
  const e1rmPrediction = useMemo(() => defaultPredictor.predict(e1rmPoints, now), [e1rmPoints, now]);

  const progressSeries: Series[] = [
    { label: t('stats.e1rm'), points: toUnit(filterPointsByRange(e1rmPoints, range, now), unit), color: th.chart.a, marker: 'circle' },
    { label: t('stats.topSet'), points: toUnit(filterPointsByRange(topPoints, range, now), unit), color: th.chart.b, marker: 'square' },
  ];

  const predictionSeries: Series[] = [];
  if (e1rmPrediction.status === 'ok') {
    predictionSeries.push(
      { label: `${t('stats.e1rm')} – ${t('stats.history')}`, points: toUnit(filterPointsByRange(e1rmPoints, range, now), unit), color: th.chart.a, marker: 'circle' },
      { label: `${t('stats.e1rm')} – ${t('stats.projected')}`, points: toUnit(e1rmPrediction.projected, unit), color: th.chart.a, dashed: true, marker: 'none' },
    );
  }
  if (topPrediction.status === 'ok') {
    predictionSeries.push(
      { label: `${t('stats.topSet')} – ${t('stats.history')}`, points: toUnit(filterPointsByRange(topPoints, range, now), unit), color: th.chart.b, marker: 'square' },
      { label: `${t('stats.topSet')} – ${t('stats.projected')}`, points: toUnit(topPrediction.projected, unit), color: th.chart.b, dashed: true, marker: 'none' },
    );
  }
  const exName = selectedProgress ? byId.get(selectedProgress)?.name ?? t('common.unknownExercise') : '';

  return (
    <Screen>
      <Segmented label={t('stats.rangeLabel')} value={range} onChange={setRange} options={TIME_RANGES.map((r) => ({ value: r, label: t(`stats.range.${r}`) }))} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, marginBottom: 10 }}>
        <Tile label={t('stats.workouts')} value={String(overall.workouts)} />
        <Tile label={t('stats.avgDuration')} value={formatDuration(overall.averageDurationMs)} />
        <Tile label={t('stats.sets')} value={String(overall.sets)} />
        <Tile label={t('stats.reps')} value={String(overall.reps)} />
      </View>

      <Card>
        <H2>{t(`stats.workoutsPer.${activity.bucket}`)}</H2>
        <BarChart title={t(`stats.workoutsPer.${activity.bucket}`)} bars={activity.buckets.map((b) => ({ t: b.start, value: b.workouts }))} formatX={bucketLabel(activity.bucket)} />
      </Card>

      <Card>
        <H2>{t('stats.durationTitle')}</H2>
        <LineChart title={t('stats.durationTitle')} series={[{ label: t('history.duration'), points: durations, color: th.chart.a }]} formatY={(v) => String(Math.round(v))} />
      </Card>

      <Card>
        <H2>{t('stats.volumeTitle')}</H2>
        <ExerciseChooser options={usedExercises} value={volumeExercise} onChange={setVolumeExercise} allowAll />
        <Segmented
          label={t('stats.volumeTitle')}
          value={volumeMetric}
          onChange={setVolumeMetric}
          options={[
            { value: 'sets', label: `${t('stats.sets')}: ${volumeTotals.sets}` },
            { value: 'reps', label: `${t('stats.reps')}: ${volumeTotals.reps}` },
          ]}
        />
        <BarChart
          title={`${t('stats.volumeTitle')} – ${volumeMetric === 'sets' ? t('stats.sets') : t('stats.reps')}`}
          bars={volume.buckets.map((b) => ({ t: b.start, value: volumeMetric === 'sets' ? b.sets : b.reps }))}
          formatX={bucketLabel(volume.bucket)}
        />
      </Card>

      <Card>
        <H2>{t('stats.progressTitle')}</H2>
        {weighted.length === 0 && !selectedProgress ? (
          <P muted>{t('stats.noProgressData')}</P>
        ) : (
          <>
            <ExerciseChooser options={weighted} value={selectedProgress} onChange={(id) => setProgressExercise(id)} />
            <LineChart title={`${t('stats.progressTitle')}: ${exName} (${unit})`} series={progressSeries} formatY={(v) => String(roundTo(v, 1))} />
          </>
        )}
      </Card>

      {selectedProgress && (
        <Card>
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <H2 style={{ marginBottom: 0, flex: 1 }}>
              {t('stats.predictionTitle')}: {exName}
            </H2>
            <Badge label={t('stats.estimateBadge')} icon="analytics-outline" />
          </Row>
          {e1rmPrediction.status !== 'ok' && topPrediction.status !== 'ok' ? (
            <Notice>{insufficientText(topPrediction)}</Notice>
          ) : (
            <>
              <LineChart title={`${t('stats.predictionTitle')} (${t('stats.estimateBadge')}): ${exName} (${unit})`} series={predictionSeries} formatY={(v) => String(roundTo(v, 1))} height={220} />
              <PredictionText label={t('stats.e1rm')} result={e1rmPrediction} unit={unit} />
              <PredictionText label={t('stats.topSet')} result={topPrediction} unit={unit} />
              {e1rmPrediction.status !== 'ok' && <Notice>{`${t('stats.e1rm')}: ${insufficientText(e1rmPrediction)}`}</Notice>}
              {topPrediction.status !== 'ok' && <Notice>{`${t('stats.topSet')}: ${insufficientText(topPrediction)}`}</Notice>}
            </>
          )}
          <Notice icon="warning-outline">{t('stats.predictionDisclaimer')}</Notice>
        </Card>
      )}

      <BodyweightCard range={range} now={now} unit={unit} />
    </Screen>
  );
}
