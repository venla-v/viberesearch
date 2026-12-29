import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isDuplicateExerciseName, searchExercises } from '../core/exerciseLibrary';
import { MUSCLE_GROUPS, type ID, type MuscleGroup } from '../core/types';
import { t } from '../i18n';
import { addCustomExercise, useExercises } from '../state/store';
import { TOUCH, useTheme } from './theme';
import { Button, Chip, Field, H2, IconButton, P } from './ui';

export function MuscleFilter({ value, onChange }: { value: MuscleGroup | null; onChange: (g: MuscleGroup | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 8 }} accessibilityLabel={t('exercises.muscleGroup')}>
      <Chip label={t('picker.all')} selected={value == null} onPress={() => onChange(null)} />
      {MUSCLE_GROUPS.map((g) => (
        <Chip key={g} label={t(`muscle.${g}`)} selected={value === g} onPress={() => onChange(value === g ? null : g)} />
      ))}
    </ScrollView>
  );
}

/** Full-screen modal for choosing one or more exercises from the library. */
export function ExercisePicker({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (ids: ID[]) => void;
}) {
  const th = useTheme();
  const { all, byId } = useExercises();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [selected, setSelected] = useState<ID[]>([]);
  const results = useMemo(() => searchExercises(all, query, group), [all, query, group]);
  const canCreate = query.trim().length > 1 && !isDuplicateExerciseName(all, query);

  const reset = () => {
    setQuery('');
    setGroup(null);
    setSelected([]);
  };
  const close = () => {
    reset();
    onClose();
  };
  const confirm = () => {
    const ids = selected;
    reset();
    onSelect(ids);
  };
  const toggle = (id: ID) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
      <View style={[styles.wrap, { backgroundColor: th.bg }]}>
        <View style={styles.inner}>
          <View style={styles.header}>
            <IconButton icon="close" label={t('common.close')} onPress={close} />
            <H2 style={{ flex: 1, marginBottom: 0, textAlign: 'center' }}>{t('picker.title')}</H2>
            <View style={{ width: TOUCH }} />
          </View>
          <Field
            label={t('picker.search')}
            value={query}
            onChangeText={setQuery}
            placeholder={t('picker.search')}
            autoCorrect={false}
            returnKeyType="search"
          />
          <MuscleFilter value={group} onChange={setGroup} />
          <FlatList
            data={results}
            keyExtractor={(e) => e.id}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            ListEmptyComponent={<P muted>{t('picker.none')}</P>}
            ListFooterComponent={
              canCreate && !group ? (
                <P muted style={{ marginTop: 12 }}>{t('picker.pickGroupToCreate', { name: query.trim() })}</P>
              ) : canCreate && group ? (
                <Button
                  variant="secondary"
                  icon="add"
                  label={t('picker.createCustom', { name: query.trim(), group: t(`muscle.${group}`) })}
                  onPress={() => {
                    const ex = addCustomExercise(query, group);
                    setSelected((s) => [...s, ex.id]);
                    setQuery('');
                  }}
                />
              ) : undefined
            }
            renderItem={({ item }) => {
              const isSel = selected.includes(item.id);
              const order = selected.indexOf(item.id) + 1;
              return (
                <Pressable
                  onPress={() => toggle(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSel }}
                  accessibilityLabel={`${item.name}, ${t(`muscle.${item.muscleGroup}`)}${item.builtIn ? '' : `, ${t('exercises.custom')}`}`}
                  style={[styles.item, { borderColor: th.border, backgroundColor: isSel ? th.highlight : 'transparent' }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: th.text, fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
                    <Text style={{ color: th.textMuted, fontSize: 14 }}>
                      {t(`muscle.${item.muscleGroup}`)}
                      {item.builtIn ? '' : ` · ${t('exercises.custom')}`}
                    </Text>
                  </View>
                  {isSel ? (
                    <View style={[styles.check, { backgroundColor: th.primary }]}>
                      <Text style={{ color: th.onPrimary, fontWeight: '800' }}>{order}</Text>
                    </View>
                  ) : (
                    <Ionicons name="add-circle-outline" size={28} color={th.textMuted} />
                  )}
                </Pressable>
              );
            }}
          />
          <Button
            label={selected.length ? t('picker.addSelected', { count: selected.length }) : t('picker.title')}
            accessibilityLabel={`${t('picker.addSelected', { count: selected.length })}: ${selected.map((id) => byId.get(id)?.name).join(', ')}`}
            icon="checkmark"
            disabled={selected.length === 0}
            onPress={confirm}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center' },
  inner: { flex: 1, width: '100%', maxWidth: 720, padding: 16, paddingTop: 48 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH + 12, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
