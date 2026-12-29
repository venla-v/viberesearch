import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { toLocalDateString } from '../../core/stats';
import { formatDuration, formatWeight } from '../../core/units';
import { setWorkoutTimes, workoutSummary } from '../../core/workout';
import { formatDateTime, strings } from '../../i18n';
import { actions, exerciseName, useStore } from '../../store/store';
import { Body, Button, Card, Field, Gap, Heading, Notice, Screen, Small, Stat } from '../../ui/components';
import { confirm } from '../../ui/dialogs';
import { useTheme } from '../../ui/theme';
import { showToast } from '../../ui/toast';
import { NoteInput, WorkoutEditor, type Updater } from '../../ui/WorkoutEditor';

const s = strings.history;

function toInput(t: number): string {
  const d = new Date(t);
  return `${toLocalDateString(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fromInput(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useStore((st) => st.workouts.find((x) => x.id === id && !x.deletedAt));
  const unit = useStore((st) => st.settings.unit);
  const custom = useStore((st) => st.customExercises);
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const [times, setTimes] = useState<{ start: string; end: string } | null>(null);
  const [timeErr, setTimeErr] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);

  if (!w) {
    return (
      <Screen>
        <Body>{s.notFound}</Body>
        <Gap />
        <Button label={strings.common.back} onPress={() => router.replace('/history')} />
      </Screen>
    );
  }

  const update: Updater = (fn) => actions.updateWorkout(w.id, fn);
  const sum = workoutSummary(w);

  const remove = async () => {
    const ok = await confirm({
      title: s.deleteConfirmTitle,
      message: s.deleteConfirm,
      confirmLabel: strings.common.delete,
      cancelLabel: strings.common.cancel,
      destructive: true,
    });
    if (!ok) return;
    const old = actions.deleteWorkout(w.id);
    if (old) showToast(s.deleted, () => actions.restoreWorkout(old));
    router.back();
  };

  const saveTimes = () => {
    if (!times) return;
    const a = fromInput(times.start);
    const b = fromInput(times.end);
    if (a == null || b == null || b < a) {
      setTimeErr(s.invalidTime);
      return;
    }
    update((x, c) => setWorkoutTimes(x, c, a, b));
    setTimes(null);
    setTimeErr(null);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: w.name,
          headerRight: () => (
            <Button
              compact
              variant={editing ? 'success' : 'ghost'}
              icon={editing ? 'checkmark' : 'create-outline'}
              label={editing ? strings.common.done : strings.common.edit}
              onPress={() => setEditing((v) => !v)}
              style={{ marginRight: 8 }}
            />
          ),
        }}
      />
      <Screen>
        {w.id.includes('~conflict~') ? <Notice tone="warning">{s.conflictCopy}</Notice> : null}
        <Card>
          <Heading level={1}>{w.name}</Heading>
          <Body muted>{`${s.started}: ${formatDateTime(w.startedAt)}`}</Body>
          {w.endedAt ? <Body muted>{`${s.ended}: ${formatDateTime(w.endedAt)}`}</Body> : null}
          <Gap h={12} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Stat label={s.duration} value={formatDuration(w.durationSec)} />
            <Stat label={strings.stats.sets} value={String(sum.sets)} />
            <Stat label={strings.stats.reps} value={String(sum.reps)} />
            <Stat label={s.volume} value={formatWeight(sum.volumeKg, unit)} />
          </View>
          {editing ? (
            times ? (
              <View style={{ marginTop: 12 }}>
                <Field label={s.startTime} value={times.start} onChangeText={(v) => setTimes({ ...times, start: v })} />
                <Field label={s.endTime} value={times.end} onChangeText={(v) => setTimes({ ...times, end: v })} error={timeErr} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button label={strings.common.save} onPress={saveTimes} style={{ flex: 1 }} />
                  <Button variant="secondary" label={strings.common.cancel} onPress={() => setTimes(null)} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <Button
                compact
                variant="ghost"
                icon="time-outline"
                label={s.editTimes}
                onPress={() => setTimes({ start: toInput(w.startedAt), end: toInput(w.endedAt ?? w.startedAt) })}
                style={{ alignSelf: 'flex-start', marginTop: 8 }}
              />
            )
          ) : null}
        </Card>

        {editing ? (
          <>
            <Card>
              <NoteInput label={strings.workout.workoutNote} value={w.note ?? ''} onChange={(note) => update((x, c) => ({ ...x, note, updatedAt: c.now }))} />
            </Card>
            <WorkoutEditor workout={w} update={update} unit={unit} onAddExercise={() => router.push(`/exercises?mode=history&workoutId=${w.id}`)} />
          </>
        ) : (
          <>
            {w.note ? (
              <Card>
                <Small>{strings.workout.workoutNote}</Small>
                <Body>{w.note}</Body>
              </Card>
            ) : null}
            {w.exercises.map((e) => {
              const name = exerciseName({ customExercises: custom }, e.exerciseId);
              return (
                <Card key={e.key}>
                  <Text
                    accessibilityRole="link"
                    onPress={() => router.push(`/exercise/${e.exerciseId}`)}
                    style={{ color: theme.primary, fontSize: 18, fontWeight: '700', marginBottom: 6 }}
                  >
                    {name}
                  </Text>
                  {e.note ? <Small style={{ marginBottom: 6 }}>{e.note}</Small> : null}
                  {e.sets.map((x, i) => (
                    <Body key={x.id}>
                      {`${strings.workout.set} ${i + 1}: ${formatWeight(x.weight, unit)} × ${x.reps ?? '–'}${x.completed ? ' ✓' : ''}`}
                    </Body>
                  ))}
                </Card>
              );
            })}
          </>
        )}

        <Gap />
        {templateName === null ? (
          <Button variant="secondary" icon="bookmark-outline" label={strings.workout.saveAsTemplate} onPress={() => setTemplateName(w.name)} />
        ) : (
          <Card>
            <Field label={strings.workout.templateNamePrompt} value={templateName} onChangeText={setTemplateName} autoFocus />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                label={strings.common.save}
                disabled={!templateName.trim()}
                onPress={() => {
                  actions.saveWorkoutAsTemplate(w, templateName.trim());
                  showToast(strings.workout.templateSaved(templateName.trim()));
                  setTemplateName(null);
                }}
                style={{ flex: 1 }}
              />
              <Button variant="secondary" label={strings.common.cancel} onPress={() => setTemplateName(null)} style={{ flex: 1 }} />
            </View>
          </Card>
        )}
        <Gap h={12} />
        <Button testID="delete-workout" variant="danger" icon="trash-outline" label={strings.common.delete} onPress={remove} />
      </Screen>
    </>
  );
}
