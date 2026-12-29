import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Banner, Button, Card, Field, Screen, T } from '@/components/ui';
import { SessionEditor } from '@/components/SessionEditor';
import { RestTimer } from '@/components/RestTimer';
import { useDataStore, useSettings } from '@/state/dataStore';
import { useWorkoutStore } from '@/state/workoutStore';
import * as W from '@/core/workout';
import { templateFromSession } from '@/core/templates';
import { choose, confirm, notify } from '@/lib/dialogs';
import { fmt, formatTime, s } from '@/i18n';
import { useTheme } from '@/theme';

/** The active workout screen (FR-7..FR-16). */
export default function ActiveWorkout() {
  const router = useRouter();
  const t = useTheme();
  const active = useWorkoutStore((st) => st.active);
  const apply = useWorkoutStore((st) => st.apply);
  const toggleSet = useWorkoutStore((st) => st.toggleSet);
  const finish = useWorkoutStore((st) => st.finish);
  const discard = useWorkoutStore((st) => st.discard);
  const sessions = useDataStore((st) => st.data.sessions);
  const custom = useDataStore((st) => st.data.exercises);
  const put = useDataStore((st) => st.put);
  const { unit } = useSettings();
  const [now, setNow] = useState(() => Date.now());
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [savedTemplate, setSavedTemplate] = useState(false);

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  if (!active) {
    return (
      <Screen>
        <T kind="muted">{s.workout.notStarted}</T>
        <Button title={s.workout.goHome} onPress={() => router.dismissTo('/')} />
      </Screen>
    );
  }

  const onFinish = async () => {
    const incomplete = W.incompleteSetCount(active);
    const done = W.completedSetCount(active);
    if (incomplete > 0) {
      const opts = [s.workout.finishAllDone, s.workout.finishAnyway];
      const msg = done === 0 ? s.workout.finishNoSets : fmt(s.workout.finishIncomplete, { n: incomplete });
      const choice = await choose(s.workout.finishTitle, msg, done === 0 ? [opts[0]] : opts);
      if (choice < 0) return;
      if (choice === 0) apply((x, n) => W.completeAllSets(x, n));
    } else if (done === 0) {
      notify(s.workout.finishTitle, s.workout.finishNoSets);
      return;
    } else if (!(await confirm(s.workout.finishTitle, '', s.workout.finish, false))) return;
    const saved = finish();
    if (saved) router.replace({ pathname: '/session/[id]', params: { id: saved.id } });
  };

  const onDiscard = async () => {
    if (await confirm(s.workout.discardTitle, s.workout.discardMsg, s.workout.discard)) {
      discard();
      router.dismissTo('/');
    }
  };

  const saveTemplate = () => {
    put('templates', templateFromSession(active, templateName ?? active.name, Date.now()));
    setTemplateName(null);
    setSavedTemplate(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          title: active.name,
          headerRight: () => <Button compact title={s.workout.finish} onPress={onFinish} style={{ marginRight: 8 }} />,
        }}
      />
      <Screen>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <T kind="label">{s.workout.elapsed}</T>
            <T style={{ fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] }} accessibilityRole="timer">
              {W.formatDuration(now - active.startedAt)}
            </T>
          </View>
          <T kind="muted">
            {s.history.started} {formatTime(active.startedAt)}
          </T>
        </View>

        <SessionEditor
          session={active}
          allSessions={sessions}
          customExercises={custom}
          unit={unit}
          update={apply}
          onToggleSet={toggleSet}
          onAddExercise={() => router.push({ pathname: '/pick-exercise', params: { target: 'workout' } })}
        />

        <Field
          label={s.workout.noteWorkout}
          placeholder={s.workout.notePlaceholder}
          value={active.notes ?? ''}
          onChangeText={(v) => apply((x, n) => W.setSessionNote(x, v, n))}
          multiline
        />

        <Card>
          {savedTemplate ? <Banner tone="success" text={s.workout.savedTemplate} /> : null}
          {templateName !== null ? (
            <>
              <Field label={s.workout.templateNamePrompt} value={templateName} onChangeText={setTemplateName} autoFocus />
              <Button title={s.common.save} onPress={saveTemplate} disabled={!templateName.trim()} />
            </>
          ) : (
            <Button
              title={s.workout.saveAsTemplate}
              icon="bookmark-outline"
              variant="secondary"
              disabled={active.exercises.length === 0}
              onPress={() => {
                setSavedTemplate(false);
                setTemplateName(active.name === s.workout.title ? '' : active.name);
              }}
            />
          )}
        </Card>

        <Button title={s.workout.finish} icon="checkmark-done" onPress={onFinish} />
        <Button title={s.workout.discard} icon="trash-outline" variant="danger" onPress={onDiscard} />
      </Screen>
      <RestTimer />
    </View>
  );
}
