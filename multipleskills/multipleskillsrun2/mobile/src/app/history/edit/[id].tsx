import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { TextInput } from 'react-native';
import { Button, confirm, notify, Screen, Text } from '@/components/ui';
import { WorkoutEditor } from '@/components/WorkoutEditor';
import { finished } from '@/core/history';
import type { Workout } from '@/core/types';
import { incompleteSetCount } from '@/core/workout';
import { t, tn } from '@/i18n';
import { useApp } from '@/store/store';
import { radius, space, useTheme } from '@/theme';

/** FR-21: edit a past workout. Changes are kept in a draft until saved. */
export default function EditWorkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const workouts = useApp((s) => s.data.workouts);
  const saveWorkout = useApp((s) => s.saveWorkout);
  const [draft, setDraft] = useState<Workout | undefined>(() => workouts[id]);
  const history = useMemo(() => finished(Object.values(workouts)), [workouts]);
  const onEdit = useCallback((fn: (w: Workout, now: number) => Workout) => setDraft((d) => (d ? fn(d, Date.now()) : d)), []);

  if (!draft) return <Screen><Text variant="muted">{t('history.notFound')}</Text></Screen>;

  async function save() {
    const w = draft!;
    const total = w.exercises.reduce((n, e) => n + e.sets.length, 0);
    const incomplete = incompleteSetCount(w);
    if (total === 0 || incomplete === total) return notify(t('workout.finishNothing'));
    if (incomplete > 0 && !(await confirm(t('workout.saveChanges'), tn(incomplete, 'workout.finishIncompleteOne', 'workout.finishIncomplete'), t('common.save')))) return;
    saveWorkout(w);
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t('workout.editTitle') }} />
      <TextInput
        accessibilityLabel={t('workout.name')}
        value={draft.name}
        onChangeText={(name) => onEdit((w) => ({ ...w, name }))}
        maxLength={60}
        style={{ fontSize: 24, fontWeight: '800', color: c.text, minHeight: 44 }}
      />
      <WorkoutEditor workout={draft} onEdit={onEdit} history={history} />
      <TextInput
        accessibilityLabel={t('workout.workoutNote')}
        placeholder={t('workout.workoutNote')}
        placeholderTextColor={c.textMuted}
        value={draft.note ?? ''}
        onChangeText={(note) => onEdit((w) => ({ ...w, note: note || undefined }))}
        multiline
        style={{ minHeight: 60, color: c.text, backgroundColor: c.surface, borderRadius: radius.md, padding: space.md, fontSize: 15 }}
      />
      <Button kind="primary" title={t('workout.saveChanges')} onPress={save} testID="save-workout-edit" />
      <Button title={t('common.cancel')} onPress={() => router.back()} />
    </Screen>
  );
}
