import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { exerciseHistory, personalBests } from '../../core/history';
import { activePredictionModel, DEFAULT_HORIZON_DAYS, type PredictionResult } from '../../core/prediction';
import { exerciseProgress, inRange, type Point } from '../../core/stats';
import type { WeightUnit } from '../../core/types';
import { formatWeight, kgToUnit, roundForDisplay } from '../../core/units';
import { formatDate, muscleLabel, rangeLabel, strings } from '../../i18n';
import { exerciseMap, useStore } from '../../store/store';
import { LineChart } from '../../ui/charts';
import { Body, Card, Heading, ListRow, Notice, Screen, Segmented, Small, Stat } from '../../ui/components';
import { RANGES } from '../../ui/format';
import { useTheme } from '../../ui/theme';

const s = strings.exercise;
const DAY = 86_400_000;

export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workouts = useStore((st) => st.workouts);
  const custom = useStore((st) => st.customExercises);
  const unit = useStore((st) => st.settings.unit);
  const theme = useTheme();
  const [range, setRange] = useState<(typeof RANGES)[number]>('6months');
  const exercise = exerciseMap({ customExercises: custom }).get(id);
  const now = Date.now();

  const all = useMemo(() => exerciseProgress(workouts, id, 'all', now), [workouts, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => all.filter((p) => inRange(p.t, range, now)), [all, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const history = useMemo(() => exerciseHistory(workouts, id), [workouts, id]);
  const bests = useMemo(() => personalBests(history), [history]);

  const conv = (pts: Point[]) => pts.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) }));
  const topPts = all.map((p) => ({ t: p.t, value: p.topSet }));
  const e1Pts = all.filter((p) => p.e1rm != null).map((p) => ({ t: p.t, value: p.e1rm as number }));
  const fmt = (v: number) => String(roundForDisplay(v));

  return (
    <>
      <Stack.Screen options={{ title: exercise?.name ?? s.progress }} />
      <Screen>
        <Heading level={1}>{exercise?.name ?? id}</Heading>
        {exercise ? <Small style={{ marginBottom: 12 }}>{muscleLabel(exercise.muscleGroup)}</Small> : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <Stat label={s.sessions} value={String(history.length)} />
          <Stat label={s.heaviest} value={formatWeight(bests.maxWeight, unit)} />
          <Stat label={s.best1rm} value={formatWeight(bests.best1RM, unit)} />
        </View>

        <Segmented label={strings.stats.range} options={RANGES.map((r) => ({ value: r, label: rangeLabel(r) }))} value={range} onChange={setRange} wrap />

        <Card>
          <Heading level={3}>{`${s.progress} (${unit})`}</Heading>
          <LineChart
            title={s.progress}
            series={[
              { label: s.e1rm, points: conv(shown.filter((p) => p.e1rm != null).map((p) => ({ t: p.t, value: p.e1rm as number }))), color: theme.chart[0], marker: 'circle' },
              { label: s.topSet, points: conv(shown.map((p) => ({ t: p.t, value: p.topSet }))), color: theme.chart[2], marker: 'square' },
            ]}
            formatY={fmt}
            emptyText={s.noData}
          />
        </Card>

        <Card>
          <Heading level={3}>{`${s.prediction} — ${strings.common.estimate}`}</Heading>
          <Notice tone="warning" icon="analytics-outline">
            <Body>{s.predictionNote}</Body>
            <Small style={{ marginTop: 4 }}>{activePredictionModel.description}</Small>
          </Notice>
          <PredictionChart label={s.e1rm} points={e1Pts} unit={unit} now={now} color={theme.chart[0]} />
          <PredictionChart label={s.topSet} points={topPts} unit={unit} now={now} color={theme.chart[2]} />
        </Card>

        <Card>
          <Heading level={3}>{s.history}</Heading>
          {history.length === 0 ? <Small>{s.noData}</Small> : null}
          {history.slice(0, 100).map((o) => (
            <ListRow
              key={o.workoutId}
              title={`${formatDate(o.startedAt)} · ${o.workoutName}`}
              subtitle={o.sets.map((x) => `${formatWeight(x.weight, unit, false)}×${x.reps ?? '–'}`).join(', ') + ` ${unit}`}
              onPress={() => router.push(`/history/${o.workoutId}`)}
            />
          ))}
        </Card>
      </Screen>
    </>
  );
}

function PredictionChart({ label, points, unit, now, color }: { label: string; points: Point[]; unit: WeightUnit; now: number; color: string }) {
  const theme = useTheme();
  const result: PredictionResult = useMemo(() => activePredictionModel.predict(points, { now }), [points, now]);
  const conv = (pts: Point[]) => pts.map((p) => ({ t: p.t, value: kgToUnit(p.value, unit) }));
  if (!result.ok) {
    const span = points.length > 1 ? Math.round((points[points.length - 1].t - points[0].t) / DAY) : 0;
    return (
      <View style={{ marginBottom: 12 }}>
        <Body style={{ fontWeight: '700' }}>{label}</Body>
        <Small>{s.predictionNeedMore(result.needSessions, result.needDays, points.length, span)}</Small>
      </View>
    );
  }
  const p = result.prediction;
  const recent = points.filter((x) => x.t >= p.points[0].t - 180 * DAY);
  const last = p.points[p.points.length - 1];
  const weeks = Math.round(DEFAULT_HORIZON_DAYS / 7);
  const perWeek = `${p.slopePerWeek >= 0 ? '+' : ''}${formatWeight(p.slopePerWeek, unit)}`;
  return (
    <View style={{ marginBottom: 16 }}>
      <Body style={{ fontWeight: '700' }}>{`${label} — ${strings.common.estimate}`}</Body>
      <LineChart
        title={`${label} ${s.prediction}`}
        series={[
          { label: `${label} (history)`, points: conv(recent), color, marker: 'circle' },
          { label: `${strings.common.estimate}`, points: conv(p.points), color: theme.chart[1], dashed: true, marker: 'none' },
        ]}
        band={{ lower: conv(p.lower), upper: conv(p.upper) }}
        formatY={(v) => String(roundForDisplay(v))}
      />
      <Small style={{ marginTop: 6 }}>{s.predictionSummary(label, perWeek, weeks, formatWeight(last.value, unit))}</Small>
    </View>
  );
}
