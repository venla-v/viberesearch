import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Card, Empty, ListRow, Screen, Segmented, T } from '@/components/ui';
import { ExerciseProgress } from '@/components/ExerciseProgress';
import { setsSummary } from '@/components/SessionEditor';
import { useDataStore, useSettings } from '@/state/dataStore';
import { findExercise } from '@/core/exerciseLibrary';
import { exerciseHistory, personalBests } from '@/core/history';
import { TIME_RANGES, type TimeRange } from '@/core/stats';
import { formatWeight } from '@/core/units';
import { formatDate, s } from '@/i18n';

/** FR-22: full history of one exercise, with progress and prediction. */
export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const sessions = useDataStore((st) => st.data.sessions);
  const custom = useDataStore((st) => st.data.exercises);
  const { unit } = useSettings();
  const [range, setRange] = useState<TimeRange>('all');
  const ex = findExercise(custom, id);
  const history = useMemo(() => exerciseHistory(sessions, id), [sessions, id]);
  const pb = useMemo(() => personalBests(sessions, id), [sessions, id]);

  return (
    <Screen>
      <Stack.Screen options={{ title: ex?.name ?? s.common.unknownExercise }} />
      <T kind="title">{ex?.name ?? s.common.unknownExercise}</T>
      {ex ? <T kind="muted">{s.muscle[ex.muscleGroup]}</T> : null}
      {pb ? (
        <Card>
          <T kind="heading">{s.exercise.bests}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Stat label={s.exercise.heaviest} value={formatWeight(pb.heaviestKg, unit)} />
            <Stat label={s.exercise.mostReps} value={String(pb.mostReps)} />
            <Stat label={s.exercise.e1rm} value={formatWeight(pb.bestE1rmKg, unit)} />
          </View>
        </Card>
      ) : null}
      <Segmented label={s.stats.range} value={range} onChange={setRange} options={TIME_RANGES.map((r) => ({ value: r, label: s.stats.ranges[r] }))} />
      <ExerciseProgress sessions={sessions} exerciseId={id} range={range} unit={unit} />
      <Card>
        <T kind="heading">{s.exercise.history}</T>
        {history.length === 0 ? <Empty text={s.exercise.noHistory} /> : null}
        {history.map((h) => (
          <ListRow
            key={h.sessionId}
            title={formatDate(h.date)}
            subtitle={`${setsSummary(h.sets, unit)} · ${s.exercise.e1rm} ${formatWeight(h.bestE1rmKg, unit)}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: h.sessionId } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ minWidth: 90 }}>
      <T kind="label">{label}</T>
      <T style={{ fontSize: 22, fontWeight: '800' }}>{value}</T>
    </View>
  );
}
