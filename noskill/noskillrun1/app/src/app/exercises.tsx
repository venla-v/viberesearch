import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { searchExercises } from '../core/exercises';
import { MUSCLE_GROUPS, type MuscleGroup } from '../core/types';
import * as W from '../core/workout';
import { muscleLabel, strings } from '../i18n';
import { actions, allExercises, useStore } from '../store/store';
import { Button, Card, Field, Heading, ListRow, Screen, Segmented, Small } from '../ui/components';
import { showToast } from '../ui/toast';

const s = strings.picker;

export default function ExercisePicker() {
  const { mode = 'browse', templateId, workoutId } = useLocalSearchParams<{
    mode?: 'workout' | 'template' | 'history' | 'browse';
    templateId?: string;
    workoutId?: string;
  }>();
  const custom = useStore((st) => st.customExercises);
  const exercises = useMemo(() => allExercises({ customExercises: custom }), [custom]);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | 'all'>('all');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<MuscleGroup>('chest');
  const [error, setError] = useState<string | null>(null);
  const results = useMemo(() => searchExercises(exercises, query, group === 'all' ? null : group), [exercises, query, group]);

  const pick = (exerciseId: string) => {
    if (mode === 'workout') {
      const history = useStore.getState().workouts;
      actions.updateActive((w, c) => W.addExercise(w, c, exerciseId, history));
      router.back();
    } else if (mode === 'history' && workoutId) {
      const all = useStore.getState().workouts;
      const target = all.find((w) => w.id === workoutId);
      const earlier = all.filter((w) => target && w.startedAt < target.startedAt);
      actions.updateWorkout(workoutId, (w, c) => W.addExercise(w, c, exerciseId, earlier));
      router.back();
    } else if (mode === 'template' && templateId) {
      actions.updateTemplate(templateId, (t, c) => W.templateAddExercise(t, c, exerciseId));
      router.back();
    } else {
      router.push(`/exercise/${exerciseId}`);
    }
  };

  const create = () => {
    try {
      const e = actions.addCustomExercise(newName, newGroup);
      showToast(s.created(e.name));
      setCreating(false);
      setNewName('');
      setError(null);
      if (mode !== 'browse') pick(e.id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const groupOptions = [{ value: 'all' as const, label: strings.common.all }, ...MUSCLE_GROUPS.map((g) => ({ value: g, label: muscleLabel(g) }))];

  return (
    <>
      <Stack.Screen options={{ title: mode === 'browse' ? s.title : s.pickTitle }} />
      <Screen>
        <Field
          testID="exercise-search"
          label={strings.common.search}
          placeholder={s.searchPlaceholder}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        <Segmented label={s.customGroup} options={groupOptions} value={group} onChange={setGroup} wrap />

        {creating ? (
          <Card>
            <Heading level={3}>{s.createCustom}</Heading>
            <Field testID="custom-name" label={s.customName} value={newName} onChangeText={setNewName} error={error} autoFocus onSubmitEditing={create} />
            <Small style={{ marginBottom: 6 }}>{s.customGroup}</Small>
            <Segmented
              label={s.customGroup}
              options={MUSCLE_GROUPS.map((g) => ({ value: g, label: muscleLabel(g) }))}
              value={newGroup}
              onChange={setNewGroup}
              wrap
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button testID="custom-save" label={strings.common.save} onPress={create} disabled={!newName.trim()} style={{ flex: 1 }} />
              <Button variant="secondary" label={strings.common.cancel} onPress={() => setCreating(false)} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : (
          <Button
            testID="create-custom"
            variant="secondary"
            icon="add"
            label={s.createCustom}
            onPress={() => {
              setNewName(query);
              if (group !== 'all') setNewGroup(group);
              setCreating(true);
            }}
            style={{ marginBottom: 12 }}
          />
        )}

        <Card style={{ paddingVertical: 4 }}>
          {results.length === 0 ? <Small style={{ paddingVertical: 12 }}>{s.noResults}</Small> : null}
          {results.map((e) => (
            <ListRow
              key={e.id}
              testID={`pick-${e.name}`}
              title={e.name}
              subtitle={`${muscleLabel(e.muscleGroup)}${e.builtIn ? '' : ` · ${s.custom}`}`}
              onPress={() => pick(e.id)}
            />
          ))}
        </Card>
      </Screen>
    </>
  );
}
