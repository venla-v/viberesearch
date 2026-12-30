import { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { searchExercises } from '@/core/exerciseLibrary';
import { EQUIPMENT, MUSCLE_GROUPS, type Equipment, type Exercise, type MuscleGroup } from '@/core/types';
import { t } from '@/i18n';
import { allExercises, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';
import { Button, Chips, Field, IconButton, ListItem, Row, Text } from './ui';

type GroupFilter = MuscleGroup | 'all';

/** Searchable, filterable exercise list (FR-1) with inline custom exercise creation (FR-2). */
export function ExerciseList({ onPick, testIDPrefix = 'exercise' }: { onPick: (e: Exercise) => void; testIDPrefix?: string }) {
  const data = useApp((s) => s.data);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupFilter>('all');
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => searchExercises(allExercises(data), query, group === 'all' ? null : group), [data, query, group]);

  if (creating) {
    return <CustomExerciseForm initialName={query} initialGroup={group === 'all' ? undefined : group} onCancel={() => setCreating(false)} onCreated={(e) => { setCreating(false); onPick(e); }} />;
  }

  return (
    <View style={{ flex: 1, gap: space.md }}>
      <Field label={t('common.search')} placeholder={t('picker.searchPlaceholder')} value={query} onChangeText={setQuery} autoCorrect={false} testID="exercise-search" />
      <Chips
        label={t('exercise.muscleGroup')}
        value={group}
        onChange={setGroup}
        options={[{ value: 'all' as GroupFilter, label: t('common.all') }, ...MUSCLE_GROUPS.map((g) => ({ value: g as GroupFilter, label: t(`muscle.${g}`) }))]}
      />
      <FlatList
        style={{ flex: 1 }}
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <ListItem
            testID={`${testIDPrefix}-${item.name}`}
            title={item.name}
            subtitle={`${t(`muscle.${item.muscleGroup}`)} · ${t(`equipment.${item.equipment}`)}${item.builtIn ? '' : ` · ${t('picker.custom')}`}`}
            onPress={() => onPick(item)}
          />
        )}
        ListEmptyComponent={query ? <Text variant="muted" style={{ paddingVertical: space.md }}>{t('picker.noResults', { q: query })}</Text> : undefined}
        ListFooterComponent={
          <Button
            style={{ marginTop: space.md }}
            icon="add"
            title={query.trim() ? t('picker.createCustom', { q: query.trim() }) : t('picker.createNew')}
            onPress={() => setCreating(true)}
          />
        }
      />
    </View>
  );
}

export function CustomExerciseForm({
  initialName = '', initialGroup, onCancel, onCreated,
}: { initialName?: string; initialGroup?: MuscleGroup; onCancel: () => void; onCreated: (e: Exercise) => void }) {
  const data = useApp((s) => s.data);
  const add = useApp((s) => s.addCustomExercise);
  const [name, setName] = useState(initialName.trim());
  const [group, setGroup] = useState<MuscleGroup>(initialGroup ?? 'chest');
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const n = name.trim();
    if (!n) return setError(t('exercise.needName'));
    if (allExercises(data).some((e) => e.name.toLowerCase() === n.toLowerCase())) return setError(t('exercise.duplicateName'));
    onCreated(add({ name: n, muscleGroup: group, equipment }));
  }

  return (
    <View style={{ gap: space.lg }}>
      <Text variant="heading">{t('exercise.newTitle')}</Text>
      <Field label={t('exercise.name')} value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} autoFocus testID="custom-exercise-name" onSubmitEditing={submit} maxLength={60} />
      <View style={{ gap: space.xs }}>
        <Text variant="label">{t('exercise.muscleGroup')}</Text>
        <Chips label={t('exercise.muscleGroup')} value={group} onChange={setGroup} options={MUSCLE_GROUPS.map((g) => ({ value: g, label: t(`muscle.${g}`) }))} />
      </View>
      <View style={{ gap: space.xs }}>
        <Text variant="label">{t('exercise.equipment')}</Text>
        <Chips label={t('exercise.equipment')} value={equipment} onChange={setEquipment} options={EQUIPMENT.map((e) => ({ value: e, label: t(`equipment.${e}`) }))} />
      </View>
      <Row>
        <Button title={t('common.cancel')} onPress={onCancel} style={{ flex: 1 }} />
        <Button title={t('exercise.create')} kind="primary" onPress={submit} style={{ flex: 1 }} testID="custom-exercise-create" />
      </Row>
    </View>
  );
}

export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={Platform.OS === 'web'}>
      <SafeAreaView style={{ flex: 1, backgroundColor: Platform.OS === 'web' ? 'rgba(0,0,0,0.45)' : c.bg }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, alignItems: 'center' }}>
          <View role="dialog" aria-modal accessibilityLabel={t('picker.title')} style={{ flex: 1, width: '100%', maxWidth: 720, backgroundColor: c.bg, padding: space.lg, gap: space.md, marginTop: Platform.OS === 'web' ? 40 : 0, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="heading">{t('picker.title')}</Text>
              <IconButton icon="close" label={t('common.close')} onPress={onClose} testID="picker-close" />
            </Row>
            {visible ? <ExerciseList onPick={(e) => { onPick(e); onClose(); }} testIDPrefix="pick" /> : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
