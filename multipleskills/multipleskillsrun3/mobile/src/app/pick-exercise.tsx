import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable } from 'react-native';

import { t } from '@/i18n';
import { MUSCLE_GROUPS, searchExercises } from '@/lib/library';
import type { MuscleGroup } from '@/lib/types';
import { addExercise } from '@/lib/workout';
import { addCustomExercise, saveTemplate, updateActive } from '@/store/actions';
import { allExercises, getState, live, useStore } from '@/store/store';
import { Button, Card, Chip, Chips, Input, Row, Screen, T } from '@/ui/components';
import { useColors } from '@/ui/theme';

/** Adds the picked exercise to the target given in the URL: the active workout or `template:<id>`. */
function pick(target: string, exerciseId: string) {
  if (target.startsWith('template:')) {
    const tp = getState().templates[target.slice(9)];
    if (tp) saveTemplate({ ...tp, exercises: [...tp.exercises, { exerciseId, sets: 3 }] });
  } else {
    updateActive((w) => addExercise(w, exerciseId, live(getState().workouts)));
  }
  router.back();
}

export default function PickExercise() {
  const { target = 'workout' } = useLocalSearchParams<{ target?: string }>();
  const custom = useStore((s) => s.exercises);
  const c = useColors();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [creating, setCreating] = useState(false);
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => searchExercises(allExercises(getState()), query, muscle), [custom, query, muscle]);

  return (
    <Screen>
      <Input label={t('picker.search')} value={query} onChangeText={setQuery} autoFocus testID="exercise-search" />
      <Row>
        <Chip label={t('picker.all')} selected={muscle === null} onPress={() => setMuscle(null)} />
        {MUSCLE_GROUPS.map((m) => <Chip key={m} label={t(`muscle.${m}`)} selected={muscle === m} onPress={() => setMuscle(m)} />)}
      </Row>
      {results.length === 0 && <T v="muted">{t('picker.none')}</T>}
      <Card style={{ padding: 0, gap: 0 }}>
        {results.map((e, i) => (
          <Pressable key={e.id} onPress={() => pick(target, e.id)} accessibilityRole="button"
            style={({ pressed }) => ({ padding: 14, minHeight: 52, borderTopWidth: i ? 1 : 0, borderColor: c.border, opacity: pressed ? 0.6 : 1 })}>
            <T>{e.name}</T>
            <T v="small">{[t(`muscle.${e.muscle}`), e.equipment, e.custom ? t('picker.custom') : ''].filter(Boolean).join(' · ')}</T>
          </Pressable>
        ))}
      </Card>
      {!creating ? (
        <Button icon="add" label={query.trim() ? t('picker.createNamed', { name: query.trim() }) : t('picker.create')} onPress={() => setCreating(true)} />
      ) : (
        <Card>
          <T v="h2">{t('picker.create')}</T>
          <Input label={t('picker.name')} value={query} onChangeText={setQuery} testID="custom-name" />
          <T v="label">{t('picker.muscle')}</T>
          <Chips options={MUSCLE_GROUPS.map((m) => ({ value: m, label: t(`muscle.${m}`) }))} value={newMuscle} onChange={setNewMuscle} label={t('picker.muscle')} />
          <Input label={t('picker.equipment')} value={equipment} onChangeText={setEquipment} />
          <Row>
            <Button v="primary" label={t('common.save')} disabled={!query.trim()} onPress={() => pick(target, addCustomExercise(query, newMuscle, equipment).id)} />
            <Button label={t('common.cancel')} onPress={() => setCreating(false)} />
          </Row>
        </Card>
      )}
    </Screen>
  );
}
