import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { formatDate, formatTime, t } from '@/i18n';
import { formatWeight } from '@/lib/units';
import { durationMs, formatDuration } from '@/lib/workout';
import { deleteWorkout, saveWorkout, saveWorkoutAsTemplate } from '@/store/actions';
import { exerciseById, useStore } from '@/store/store';
import { Button, Card, Input, Row, Screen, T } from '@/ui/components';
import { confirm, notify } from '@/ui/confirm';
import { WorkoutEditor } from '@/ui/WorkoutEditor';

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useStore((s) => s.workouts[id]);
  const unit = useStore((s) => s.settings.unit);
  const [editing, setEditing] = useState(false);

  if (!w || w.deleted) return <Screen><T v="muted">{t('history.notFound')}</T></Screen>;
  const title = w.templateName || t('history.defaultName');

  return (
    <Screen>
      <T v="title">{title}</T>
      <T v="muted">{formatDate(w.startedAt)} · {formatTime(w.startedAt)}–{w.endedAt ? formatTime(w.endedAt) : ''}</T>
      <T>{t('history.duration')}: {formatDuration(durationMs(w))}</T>
      {editing ? (
        <>
          <Input label={t('workout.note')} value={w.note ?? ''} onChangeText={(note) => saveWorkout({ ...w, note })} />
          <WorkoutEditor workout={w} onChange={saveWorkout} showPrevious={false} />
          <Button v="primary" label={t('common.done')} onPress={() => setEditing(false)} />
        </>
      ) : (
        <>
          {w.note ? <T v="muted">{w.note}</T> : null}
          {w.exercises.map((e) => (
            <Card key={e.id}>
              <T v="h2">{exerciseById(e.exerciseId)?.name ?? t('common.unknownExercise')}</T>
              {e.sets.map((s, i) => (
                <T key={s.id}>{i + 1}.  {formatWeight(s.weight, unit) || '–'} {unit} × {s.reps ?? '–'}</T>
              ))}
              {e.note ? <T v="small">{e.note}</T> : null}
            </Card>
          ))}
          <Row>
            <Button icon="create-outline" label={t('common.edit')} onPress={() => setEditing(true)} />
            <Button icon="bookmark-outline" label={t('history.saveAsTemplate')}
              onPress={() => { const name = `${title} ${formatDate(w.startedAt)}`; saveWorkoutAsTemplate(w, name); notify(t('history.templateSaved', { name })); }} />
            <Button v="danger" icon="trash-outline" label={t('common.delete')}
              onPress={async () => { if (await confirm(t('history.deleteConfirm'))) { deleteWorkout(w.id); router.back(); } }} />
          </Row>
        </>
      )}
    </Screen>
  );
}
