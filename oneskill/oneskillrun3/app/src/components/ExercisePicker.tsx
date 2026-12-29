import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isDuplicateExerciseName, searchExercises } from '../core/library';
import { newId } from '../core/ids';
import { MUSCLE_GROUPS, type Equipment, type Exercise, type MuscleGroup } from '../core/types';
import { t } from '../i18n';
import { useExercises, useStore } from '../state/store';
import { MIN_TOUCH, useTheme } from '../theme';
import { Button, Field, Segmented } from './ui';

export function MuscleFilter({ value, onChange }: { value: MuscleGroup | null; onChange: (g: MuscleGroup | null) => void }) {
  return (
    <Segmented
      label={t('exercises.muscleGroup')}
      value={(value ?? 'all') as string}
      onChange={(v) => onChange(v === 'all' ? null : (v as MuscleGroup))}
      options={[{ value: 'all', label: t('common.all') }, ...MUSCLE_GROUPS.map((g) => ({ value: g, label: t(`muscle.${g}`) }))]}
    />
  );
}

/** Form for FR-2. Returns the new exercise via onCreated. */
export function CustomExerciseForm({ initialName = '', onCreated, onCancel }: { initialName?: string; onCreated: (e: Exercise) => void; onCancel: () => void }) {
  const { list } = useExercises();
  const put = useStore((s) => s.put);
  const th = useTheme();
  const [name, setName] = useState(initialName);
  const [group, setGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const n = name.trim();
    if (!n) return setError(t('exercises.nameRequired'));
    if (isDuplicateExerciseName(list, n)) return setError(t('exercises.duplicateName'));
    const ex: Exercise = { id: newId(), updatedAt: Date.now(), name: n, muscleGroup: group, equipment, builtIn: false };
    put('exercises', ex);
    onCreated(ex);
  };

  return (
    <View>
      <Field label={t('exercises.name')} value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} autoFocus maxLength={60} onSubmitEditing={save} />
      <Text style={stylesLabel(th.textMuted)}>{t('exercises.muscleGroup')}</Text>
      <Segmented label={t('exercises.muscleGroup')} value={group} onChange={setGroup} options={MUSCLE_GROUPS.map((g) => ({ value: g, label: t(`muscle.${g}`) }))} />
      <Text style={stylesLabel(th.textMuted)}>{t('exercises.equipmentLabel')}</Text>
      <Segmented
        label={t('exercises.equipmentLabel')}
        value={equipment}
        onChange={setEquipment}
        options={(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'] as Equipment[]).map((e) => ({ value: e, label: t(`equipment.${e}`) }))}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={t('common.cancel')} variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
        <Button title={t('common.save')} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const stylesLabel = (color: string) => ({ color, fontSize: 14, fontWeight: '600' as const, marginBottom: 4 });

export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (exerciseId: string) => void }) {
  const th = useTheme();
  const { list } = useExercises();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [creating, setCreating] = useState(false);
  const results = useMemo(() => searchExercises(list, q, group), [list, q, group]);

  const pick = (id: string) => {
    onPick(id);
    setQ('');
    setCreating(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={{ flex: 1, backgroundColor: th.bg }}>
        <View style={styles.wrap}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: th.text }]} accessibilityRole="header">
              {creating ? t('exercises.newExercise') : t('picker.title')}
            </Text>
            <Button title={t('common.close')} variant="ghost" onPress={onClose} compact />
          </View>
          {creating ? (
            <CustomExerciseForm initialName={q} onCreated={(e) => pick(e.id)} onCancel={() => setCreating(false)} />
          ) : (
            <>
              <Field label={t('common.search')} placeholder={t('picker.searchPlaceholder')} value={q} onChangeText={setQ} autoFocus autoCorrect={false} />
              <MuscleFilter value={group} onChange={setGroup} />
              <FlatList
                data={results}
                keyExtractor={(e) => e.id}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={<Text style={{ color: th.textMuted, padding: 8 }}>{t('picker.noResults')}</Text>}
                ListFooterComponent={
                  <Button
                    title={q.trim() ? t('picker.createCustom', { name: q.trim() }) : t('exercises.newExercise')}
                    variant="secondary"
                    onPress={() => setCreating(true)}
                    style={{ marginTop: 12, marginBottom: 40 }}
                  />
                }
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => pick(item.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${t(`muscle.${item.muscleGroup}`)}`}
                    style={({ pressed }) => [styles.item, { borderColor: th.border, backgroundColor: pressed ? th.cardAlt : th.card }]}
                  >
                    <Text style={{ color: th.text, fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
                    <Text style={{ color: th.textMuted, fontSize: 13 }}>
                      {t(`muscle.${item.muscleGroup}`)}
                      {item.builtIn ? '' : ` · ${t('exercises.custom')}`}
                    </Text>
                  </Pressable>
                )}
              />
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  item: { minHeight: MIN_TOUCH + 8, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, marginBottom: 6 },
});
