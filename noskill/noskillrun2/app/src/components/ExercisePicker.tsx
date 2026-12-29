import { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { allExercises, searchExercises, validateExerciseName } from '../core/exercises';
import type { Exercise, MuscleGroup } from '../core/types';
import { MUSCLE_GROUPS } from '../core/types';
import { t } from '../i18n';
import { useData } from '../store/data';
import { space, useTheme } from '../theme';
import { Button, Chip, Field, H2, IconButton, Muted, Row } from './ui';

export function MuscleFilter({ value, onChange }: { value: MuscleGroup | null; onChange: (g: MuscleGroup | null) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel={t('exercises.muscleGroup')}>
      <Chip label={t('muscle.all')} selected={value === null} onPress={() => onChange(null)} />
      {MUSCLE_GROUPS.map((g) => (
        <Chip key={g} label={t(`muscle.${g}`)} selected={value === g} onPress={() => onChange(value === g ? null : g)} />
      ))}
    </View>
  );
}

export function useExerciseList(): Exercise[] {
  const custom = useData((s) => s.exercises);
  return useMemo(() => allExercises(custom), [custom]);
}

/** Library search + muscle-group filter, used by both the picker and the library screen. */
export function ExerciseBrowser({ onSelect, renderRight }: { onSelect: (e: Exercise) => void; renderRight?: (e: Exercise) => React.ReactNode }) {
  const th = useTheme();
  const list = useExerciseList();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const addCustom = useData((s) => s.addCustomExercise);
  const results = useMemo(() => searchExercises(list, query, group), [list, query, group]);
  const canCreate = query.trim().length > 0 && validateExerciseName(query, list) === null;

  return (
    <View style={{ flex: 1, gap: space.md }}>
      <Field
        placeholder={t('exercises.searchPlaceholder')}
        accessibilityLabel={t('exercises.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
      />
      <MuscleFilter value={group} onChange={setGroup} />
      {canCreate ? (
        <Button
          kind="secondary"
          icon="add"
          title={t('exercises.create', { name: query.trim() })}
          onPress={() => {
            const id = addCustom(query, group ?? 'core');
            onSelect(useData.getState().exercises[id]);
            setQuery('');
          }}
        />
      ) : null}
      <FlatList
        data={results}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Muted>{t('exercises.noResults')}</Muted>}
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: th.border }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${t(`muscle.${item.muscleGroup}`)}${item.builtIn ? '' : `, ${t('exercises.custom')}`}`}
              onPress={() => onSelect(item)}
              style={({ pressed }) => ({ flex: 1, minHeight: 56, justifyContent: 'center', paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ color: th.text, fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
              <Text style={{ color: th.muted, fontSize: 14 }}>
                {t(`muscle.${item.muscleGroup}`)}
                {item.builtIn ? '' : ` · ${t('exercises.custom')}`}
              </Text>
            </Pressable>
            {renderRight?.(item)}
          </View>
        )}
      />
    </View>
  );
}

export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (exerciseId: string) => void }) {
  const th = useTheme();
  return (
    <Modal visible={visible} animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={{ flex: 1, backgroundColor: th.bg }}>
        <View style={{ flex: 1, padding: space.lg, gap: space.md, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>{t('exercises.pick')}</H2>
            <IconButton icon="close" label={t('common.close')} onPress={onClose} />
          </Row>
          {visible ? (
            <ExerciseBrowser
              onSelect={(e) => {
                onPick(e.id);
                onClose();
              }}
            />
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}
