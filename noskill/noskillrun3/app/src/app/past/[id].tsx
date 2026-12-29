// View, edit or delete a past workout (FR-21). Edits save automatically.

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useDialog } from '../../components/Dialog';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { Banner, Button, Card, EmptyState, Field, Row, Screen, T } from '../../components/ui';
import { fromDateKey, toDateKey } from '../../core/dates';
import { isCountedSet } from '../../core/history';
import { formatDuration, renameWorkout, setWorkoutNote, setWorkoutTimes, workoutDurationMs } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { deleteWorkout, saveWorkoutAsTemplate, updatePastWorkout } from '../../store/actions';
import { useAppState } from '../../store/store';

function hhmm(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function PastWorkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useAppState((d) => d.workouts[id]);
  const dialog = useDialog();
  const [editingTime, setEditingTime] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);

  if (!w) {
    return (
      <Screen>
        <EmptyState text={t('history.notFound')} />
      </Screen>
    );
  }

  const sets = w.exercises.reduce((n, e) => n + e.sets.filter(isCountedSet).length, 0);

  async function remove() {
    const ok = await dialog.confirm({
      title: t('history.deleteTitle'),
      message: t('history.deleteMessage'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (ok) {
      deleteWorkout(id);
      router.back();
    }
  }

  async function rename() {
    const name = await dialog.prompt({
      title: t('workout.workoutName'),
      label: t('common.name'),
      defaultValue: w!.name,
    });
    if (name?.trim()) updatePastWorkout(id, (x, at) => renameWorkout(x, name.trim(), at));
  }

  async function editNote() {
    const note = await dialog.prompt({
      title: t('workout.workoutNote'),
      label: t('common.note'),
      defaultValue: w!.note ?? '',
    });
    if (note !== null) updatePastWorkout(id, (x, at) => setWorkoutNote(x, note.trim(), at));
  }

  async function saveTemplate() {
    const name = await dialog.prompt({
      title: t('workout.saveAsTemplate'),
      label: t('workout.templateName'),
      defaultValue: w!.name,
    });
    if (name === null) return;
    const tpl = saveWorkoutAsTemplate(w!, name);
    await dialog.alert({ title: t('workout.templateSaved', { name: tpl.name }) });
  }

  function openTimeEditor() {
    setDate(toDateKey(w!.startedAt));
    setTime(hhmm(w!.startedAt));
    setDuration(String(Math.round(workoutDurationMs(w!) / 60000)));
    setTimeError(null);
    setEditingTime(true);
  }

  function saveTimes() {
    const day = fromDateKey(date);
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    const mins = Number(duration);
    if (
      day === null ||
      !m ||
      Number(m[1]) > 23 ||
      Number(m[2]) > 59 ||
      !Number.isFinite(mins) ||
      mins < 0 ||
      mins > 24 * 60
    ) {
      setTimeError(t('history.invalidTime'));
      return;
    }
    const d = new Date(day);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    updatePastWorkout(id, (x, at) => setWorkoutTimes(x, d.getTime(), mins * 60000, at));
    setEditingTime(false);
  }

  return (
    <>
      <Stack.Screen options={{ title: w.name }} />
      <Screen>
        <Card>
          <T variant="heading">{w.name}</T>
          <T>{formatDateTime(w.startedAt)}</T>
          <T variant="muted">{`${formatDuration(workoutDurationMs(w))} · ${t('history.sets', { count: sets })}`}</T>
          {w.note ? <T variant="small">{`${t('common.note')}: ${w.note}`}</T> : null}
          <Row style={{ flexWrap: 'wrap' }}>
            <Button compact variant="secondary" icon="edit" label={t('workout.workoutName')} onPress={rename} />
            <Button
              compact
              variant="secondary"
              icon="note"
              label={w.note ? t('workout.workoutNote') : t('workout.addNote')}
              onPress={editNote}
            />
            <Button
              compact
              variant="secondary"
              icon="history"
              label={t('history.saveTimes')}
              onPress={openTimeEditor}
            />
            <Button
              compact
              variant="secondary"
              icon="copy"
              label={t('workout.saveAsTemplate')}
              onPress={saveTemplate}
            />
          </Row>
        </Card>
        {editingTime ? (
          <Card>
            <Field label={t('history.date')} value={date} onChangeText={setDate} />
            <Field label={t('history.startTime')} value={time} onChangeText={setTime} />
            <Field
              label={t('history.duration')}
              value={duration}
              onChangeText={setDuration}
              keyboardType="number-pad"
              error={timeError}
            />
            <Row>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                onPress={() => setEditingTime(false)}
                style={{ flex: 1 }}
              />
              <Button label={t('common.save')} onPress={saveTimes} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : null}
        <Banner text={t('history.editHint')} />
        <WorkoutEditor
          workout={w}
          onUpdate={(fn) => updatePastWorkout(id, fn)}
          onAddExercise={() => router.push({ pathname: '/exercises', params: { target: `past:${id}` } })}
        />
        <Button label={t('history.deleteWorkout')} icon="trash" variant="danger" onPress={remove} />
      </Screen>
    </>
  );
}
