import React, { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Empty, Field, Screen, T } from '@/components/ui';
import { SessionEditor, setsSummary } from '@/components/SessionEditor';
import { useDataStore, useSettings } from '@/state/dataStore';
import { findExercise } from '@/core/exerciseLibrary';
import { countedSets } from '@/core/history';
import { formatDuration, sessionDurationMs, setSessionNote } from '@/core/workout';
import type { WorkoutSession } from '@/core/types';
import { confirm } from '@/lib/dialogs';
import { formatDate, formatTime, s } from '@/i18n';

/** FR-21: view, edit or delete a past workout. */
export default function SessionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const session = useDataStore((st) => st.data.sessions[id]);
  const sessions = useDataStore((st) => st.data.sessions);
  const custom = useDataStore((st) => st.data.exercises);
  const put = useDataStore((st) => st.put);
  const remove = useDataStore((st) => st.remove);
  const { unit } = useSettings();
  const [editing, setEditing] = useState(false);

  if (!session || session.deleted) {
    return (
      <Screen>
        <Empty text={s.history.notFound} />
      </Screen>
    );
  }

  const update = (fn: (x: WorkoutSession, now: number) => WorkoutSession) => {
    const current = useDataStore.getState().data.sessions[id];
    if (current) put('sessions', fn(current, Date.now()));
  };

  const del = async () => {
    if (await confirm(s.history.deleteTitle, s.history.deleteMsg, s.common.delete)) {
      remove('sessions', id);
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: session.name }} />
      <Card>
        <T kind="heading">{formatDate(session.startedAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</T>
        <T kind="muted">
          {s.history.started} {formatTime(session.startedAt)} · {s.history.ended} {session.endedAt ? formatTime(session.endedAt) : '–'} · {s.history.duration}{' '}
          {formatDuration(sessionDurationMs(session))}
        </T>
      </Card>

      {editing ? (
        <>
          <Field label={s.template.name} value={session.name} onChangeText={(v) => update((x, now) => ({ ...x, name: v, updatedAt: now }))} />
          <SessionEditor
            session={session}
            allSessions={sessions}
            customExercises={custom}
            unit={unit}
            update={update}
            onAddExercise={() => router.push({ pathname: '/pick-exercise', params: { target: 'session', id } })}
          />
          <Field label={s.workout.noteWorkout} value={session.notes ?? ''} onChangeText={(v) => update((x, now) => setSessionNote(x, v, now))} multiline />
          <Button title={s.common.done} icon="checkmark" onPress={() => setEditing(false)} />
        </>
      ) : (
        <>
          {session.exercises.map((e) => (
            <Card key={e.id}>
              <Button
                variant="ghost"
                compact
                style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                title={findExercise(custom, e.exerciseId)?.name ?? s.common.unknownExercise}
                onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: e.exerciseId } })}
              />
              {e.sets.map((set, i) => (
                <View key={set.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T kind="muted">
                    {s.workout.set} {i + 1}
                  </T>
                  <T style={{ opacity: set.completed ? 1 : 0.6 }}>
                    {setsSummary([set], unit)}
                    {set.completed ? '' : ' (–)'}
                  </T>
                </View>
              ))}
              {countedSets(e.sets).length === 0 ? <T kind="small">–</T> : null}
              {e.notes ? <T kind="small">{e.notes}</T> : null}
            </Card>
          ))}
          {session.notes ? (
            <Card>
              <T kind="label">{s.workout.noteWorkout}</T>
              <T>{session.notes}</T>
            </Card>
          ) : null}
          <Button title={s.common.edit} icon="create-outline" variant="secondary" onPress={() => setEditing(true)} />
          <Button title={s.common.delete} icon="trash-outline" variant="danger" onPress={del} />
        </>
      )}
    </Screen>
  );
}
