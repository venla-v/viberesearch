import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { BUILTIN_EXERCISES, MUSCLE_GROUPS } from './exercises';
import { live, upsert, useStore } from './store';
import { useTheme } from './theme';
import { Button, Field, H1, Row, Txt } from './ui';
import { t } from './i18n';
import { uid } from './logic/id';
import type { Exercise, MuscleGroup } from './types';

export function useExercises(): Exercise[] {
  const custom = useStore((s) => s.data.exercises);
  return [...BUILTIN_EXERCISES, ...live(custom)];
}
export function useExerciseName() {
  const all = useExercises();
  return (id: string) => all.find((e) => e.id === id)?.name ?? '?';
}

/** FR-1/FR-2: searchable, filterable library with custom exercises. */
export function ExercisePicker({ visible, onPick, onClose }: { visible: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const th = useTheme();
  const all = useExercises();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [creating, setCreating] = useState(false);
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>('chest');

  const list = all
    .filter((e) => (!muscle || e.muscle === muscle) && e.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const pick = (id: string) => {
    setQ(''); setCreating(false);
    onPick(id);
  };
  const create = () => {
    const name = q.trim();
    if (!name) return;
    const ex: Exercise = { id: uid(), name, muscle: newMuscle, updatedAt: 0 };
    upsert('exercises', ex);
    pick(ex.id);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={{ flex: 1, backgroundColor: th.bg, alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 720, padding: 16 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H1>{t.picker.title}</H1>
            <Button small label={t.common.close} onPress={onClose} />
          </Row>
          <Field label={t.picker.search} value={q} onChangeText={setQ} autoFocus placeholder="Squat" />
          <ScrollView horizontal style={{ flexGrow: 0, marginBottom: 8 }} contentContainerStyle={{ gap: 6 }}>
            <Button small label={t.picker.all} selected={!muscle} onPress={() => setMuscle(null)} />
            {MUSCLE_GROUPS.map((m) => <Button key={m} small label={t.muscles[m]} selected={muscle === m} onPress={() => setMuscle(m)} />)}
          </ScrollView>
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
            {list.map((e) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                accessibilityLabel={`${e.name}, ${t.muscles[e.muscle]}`}
                onPress={() => pick(e.id)}
                style={({ pressed }) => ({ paddingVertical: 14, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: th.border, opacity: pressed ? 0.6 : 1 })}
              >
                <Txt style={{ fontSize: 17 }}>{e.name}</Txt>
                <Txt muted style={{ fontSize: 14 }}>{t.muscles[e.muscle]}{e.builtin ? '' : ` · ${t.picker.custom}`}</Txt>
              </Pressable>
            ))}
            {!list.length && <Txt muted style={{ marginVertical: 12 }}>{t.picker.noResults}</Txt>}
            <View style={{ marginTop: 16 }}>
              {!creating ? (
                <Button label={t.picker.createCustom} onPress={() => setCreating(true)} />
              ) : (
                <View>
                  <Field label={t.picker.customName} value={q} onChangeText={setQ} />
                  <Txt muted style={{ fontSize: 14, marginBottom: 4 }}>{t.picker.muscle}</Txt>
                  <Row wrap style={{ marginBottom: 12 }}>
                    {MUSCLE_GROUPS.map((m) => <Button key={m} small label={t.muscles[m]} selected={newMuscle === m} onPress={() => setNewMuscle(m)} />)}
                  </Row>
                  <Button variant="primary" label={t.picker.create} onPress={create} disabled={!q.trim()} />
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
