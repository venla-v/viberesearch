// Create a custom exercise (FR-2).

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Screen, Segmented, T } from '../components/ui';
import { allExercises, validateCustomExerciseName } from '../core/exerciseLibrary';
import { MUSCLE_GROUPS, type Equipment, type MuscleGroup } from '../core/types';
import { t } from '../i18n';
import { addCustomExercise } from '../store/actions';
import { useAppState } from '../store/store';

const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

export default function NewExercise() {
  const params = useLocalSearchParams<{ name?: string }>();
  const custom = useAppState((d) => d.exercises);
  const [name, setName] = useState(params.name ?? '');
  const [group, setGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [error, setError] = useState<string | null>(null);

  function save() {
    const problem = validateCustomExerciseName(name, allExercises(custom, true));
    if (problem) {
      setError(
        {
          empty: t('exercises.errorEmpty'),
          duplicate: t('exercises.errorDuplicate'),
          tooLong: t('exercises.errorTooLong'),
        }[problem],
      );
      return;
    }
    addCustomExercise(name, group, equipment);
    router.back();
  }

  return (
    <Screen>
      <Field
        label={t('common.name')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        error={error}
        autoFocus
        maxLength={60}
        testID="custom-name"
      />
      <T variant="label">{t('exercises.muscleGroup')}</T>
      <Segmented
        label={t('exercises.muscleGroup')}
        value={group}
        onChange={setGroup}
        options={MUSCLE_GROUPS.map((g) => ({ value: g, label: t(`muscle.${g}`) }))}
      />
      <T variant="label">{t('exercises.equipment')}</T>
      <Segmented
        label={t('exercises.equipment')}
        value={equipment}
        onChange={setEquipment}
        options={EQUIPMENT.map((e) => ({ value: e, label: t(`equipment.${e}`) }))}
      />
      <Button label={t('common.save')} onPress={save} testID="save-custom" />
    </Screen>
  );
}
