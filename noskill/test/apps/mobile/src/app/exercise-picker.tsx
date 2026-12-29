import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EQUIPMENT, MUSCLE_GROUPS, filterExercises, type Equipment, type MuscleGroup } from '@gym/core';
import { Body, Button, Card, Chip, Field, H2, ListItem, Row } from '../components/ui';
import { useApp, useData } from '../lib/AppContext';
import { useTheme } from '../lib/theme';

/** FR-1 searchable/filterable library, FR-2 custom exercises; adds to a template or a workout. */
export default function ExercisePicker() {
  const { target, id } = useLocalSearchParams<{ target: 'template' | 'workout'; id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { mutate } = useApp();
  const { data: exercises } = useData((s) => s.listExercises());
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<MuscleGroup>('chest');
  const [newEquipment, setNewEquipment] = useState<Equipment>('barbell');

  const list = useMemo(() => filterExercises(exercises ?? [], query, group), [exercises, query, group]);

  async function add(exerciseId: string, name: string) {
    if (target === 'template') await mutate((s) => s.addTemplateExercise(id, exerciseId));
    else await mutate((s) => s.addWorkoutExercise(id, exerciseId));
    setAdded((a) => [...a, name]);
  }

  async function createCustom() {
    if (!newName.trim()) return;
    const ex = await mutate((s) => s.createCustomExercise({ name: newName, muscleGroup: newGroup, equipment: newEquipment }));
    setCreating(false);
    setNewName('');
    await add(ex.id, ex.name);
  }

  function confirmDeleteCustom(exId: string, name: string) {
    Alert.alert(t('picker.deleteCustomTitle'), t('picker.deleteCustomBody', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => mutate((s) => s.deleteCustomExercise(exId)) },
    ]);
  }

  const header = (
    <View style={{ gap: 12, paddingBottom: 12 }}>
      <Field label={t('picker.search')} value={query} onChangeText={setQuery} placeholder={t('picker.searchPlaceholder')} autoCorrect={false} clearButtonMode="while-editing" />
      <Row>
        <Chip label={t('picker.all')} selected={group === null} onPress={() => setGroup(null)} />
        {MUSCLE_GROUPS.map((g) => (
          <Chip key={g} label={t(`muscle.${g}`)} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />
        ))}
      </Row>
      {added.length ? (
        <Body accessibilityLiveRegion="polite" style={{ color: theme.success, fontWeight: '700' }}>
          {t('picker.added', { names: added.join(', ') })}
        </Body>
      ) : null}
      {creating ? (
        <Card>
          <H2>{t('picker.newCustom')}</H2>
          <Field label={t('picker.name')} value={newName} onChangeText={setNewName} autoFocus />
          <Body>{t('picker.muscleGroup')}</Body>
          <Row>
            {MUSCLE_GROUPS.map((g) => (
              <Chip key={g} label={t(`muscle.${g}`)} selected={newGroup === g} onPress={() => setNewGroup(g)} />
            ))}
          </Row>
          <Body>{t('picker.equipment')}</Body>
          <Row>
            {EQUIPMENT.map((e) => (
              <Chip key={e} label={t(`equipment.${e}`)} selected={newEquipment === e} onPress={() => setNewEquipment(e)} />
            ))}
          </Row>
          <Row>
            <Button title={t('common.cancel')} variant="ghost" onPress={() => setCreating(false)} />
            <Button title={t('picker.createAndAdd')} onPress={createCustom} disabled={!newName.trim()} />
          </Row>
        </Card>
      ) : (
        <Button title={t('picker.newCustom')} variant="secondary" icon="＋" onPress={() => { setNewName(query); setCreating(true); }} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Stack.Screen options={{ headerRight: () => <Button title={t('common.done')} variant="ghost" onPress={() => router.back()} /> }} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 48 }}
        ListEmptyComponent={<Body muted>{t('picker.noResults')}</Body>}
        renderItem={({ item }) => (
          <ListItem
            title={item.name}
            subtitle={`${t(`muscle.${item.muscleGroup}`)} · ${t(`equipment.${item.equipment}`)}${item.isCustom ? ` · ${t('picker.custom')}` : ''}`}
            onPress={() => add(item.id, item.name)}
            accessibilityHint={t('picker.addHint')}
            right={
              item.isCustom ? (
                <Button title={t('common.delete')} variant="ghost" accessibilityLabel={t('common.deleteNamed', { name: item.name })} onPress={() => confirmDeleteCustom(item.id, item.name)} />
              ) : (
                <Body style={{ color: theme.primary, fontSize: 24 }}>＋</Body>
              )
            }
          />
        )}
      />
    </View>
  );
}
