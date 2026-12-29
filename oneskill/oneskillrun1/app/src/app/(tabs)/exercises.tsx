import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { showToast } from '../../components/Dialog';
import { MuscleFilter } from '../../components/ExercisePicker';
import { useTheme } from '../../components/theme';
import { Button, Card, Field, H2, ListItem, P, Segmented } from '../../components/ui';
import { isDuplicateExerciseName, searchExercises } from '../../core/exerciseLibrary';
import { MUSCLE_GROUPS, type MuscleGroup } from '../../core/types';
import { t } from '../../i18n';
import { addCustomExercise, useExercises } from '../../state/store';

function AddCustom({ onDone }: { onDone: () => void }) {
  const { all } = useExercises();
  const [name, setName] = useState('');
  const [group, setGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!name.trim()) return setError(t('exercises.errorEmpty'));
    if (isDuplicateExerciseName(all, name)) return setError(t('exercises.errorDuplicate'));
    addCustomExercise(name, group, equipment);
    showToast(t('exercises.created'));
    onDone();
  };
  return (
    <Card>
      <H2>{t('exercises.addCustom')}</H2>
      <Field label={t('exercises.name')} value={name} onChangeText={(v) => { setName(v); setError(null); }} maxLength={60} error={error} autoFocus testID="custom-name" />
      <P style={{ fontWeight: '600', marginBottom: 6 }}>{t('exercises.muscleGroup')}</P>
      <Segmented label={t('exercises.muscleGroup')} value={group} onChange={setGroup} options={MUSCLE_GROUPS.map((g) => ({ value: g, label: t(`muscle.${g}`) }))} />
      <Field label={t('exercises.equipment')} value={equipment} onChangeText={setEquipment} maxLength={40} />
      <Button icon="checkmark" label={t('common.save')} onPress={submit} testID="custom-save" />
      <Button variant="ghost" label={t('common.cancel')} onPress={onDone} />
    </Card>
  );
}

export default function Exercises() {
  const th = useTheme();
  const { all } = useExercises();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [adding, setAdding] = useState(false);
  const results = useMemo(() => searchExercises(all, query, group), [all, query, group]);

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={{ padding: 16, alignItems: 'center' }}
      keyboardShouldPersistTaps="handled"
      data={results}
      keyExtractor={(e) => e.id}
      ListHeaderComponent={
        <View style={{ width: '100%', maxWidth: 720 }}>
          {adding ? (
            <AddCustom onDone={() => setAdding(false)} />
          ) : (
            <Button variant="secondary" icon="add" label={t('exercises.addCustom')} onPress={() => setAdding(true)} testID="add-custom" />
          )}
          <Field label={t('picker.search')} value={query} onChangeText={setQuery} placeholder={t('picker.search')} autoCorrect={false} />
          <MuscleFilter value={group} onChange={setGroup} />
        </View>
      }
      ListEmptyComponent={<P muted>{t('picker.none')}</P>}
      renderItem={({ item }) => (
        <View style={{ width: '100%', maxWidth: 720 }}>
          <ListItem
            title={item.name}
            subtitle={`${t(`muscle.${item.muscleGroup}`)}${item.equipment ? ` · ${item.equipment}` : ''}${item.builtIn ? '' : ` · ${t('exercises.custom')}`}`}
            onPress={() => router.push(`/exercise/${item.id}`)}
          />
        </View>
      )}
    />
  );
}
