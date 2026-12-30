import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { useNav } from '../nav';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { Btn, Card, Chips, Field, H2, Muted, notify, Screen } from '../ui';
import { searchExercises } from '../core/library';
import { AppData, MUSCLE_GROUPS, MuscleGroup } from '../core/types';
import { uid } from '../core/workout';

export const exName = (data: AppData, id: string) => data.exercises.find(e => e.id === id)?.name ?? '?';

const groupOptions = [{ value: 'all' as const, label: t.common.all }, ...MUSCLE_GROUPS.map(g => ({ value: g, label: t.muscle[g] }))];

/** Searchable, filterable library with custom exercise creation (FR-1, FR-2). */
function ExerciseList({ onPick }: { onPick: (id: string) => void }) {
  const { data, upsert } = useStore();
  const c = useTheme();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | 'all'>('all');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [newGroup, setNewGroup] = useState<MuscleGroup>('chest');
  const list = searchExercises(data.exercises, query, group === 'all' ? undefined : group);

  const create = () => {
    if (!name.trim()) return notify(t.picker.customName);
    const id = uid();
    upsert('exercises', { id, updatedAt: 0, name: name.trim(), muscleGroup: newGroup, builtIn: false });
    setName('');
    setCreating(false);
    onPick(id);
  };

  return (
    <View style={{ gap: 10 }}>
      <Field label={t.common.search} value={query} onChangeText={setQuery} autoCorrect={false} />
      <Chips label={t.picker.group} options={groupOptions} value={group} onChange={setGroup} />
      {creating ? (
        <Card>
          <H2>{t.picker.custom}</H2>
          <Field label={t.picker.customName} value={name} onChangeText={setName} autoFocus />
          <Chips label={t.picker.group} options={groupOptions.slice(1) as { value: MuscleGroup; label: string }[]} value={newGroup} onChange={setNewGroup} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn kind="primary" label={t.picker.create} onPress={create} />
            <Btn label={t.common.cancel} onPress={() => setCreating(false)} />
          </View>
        </Card>
      ) : (
        <Btn label={`+ ${t.picker.custom}`} onPress={() => { setName(query); setCreating(true); }} />
      )}
      {!list.length && <Muted>{t.picker.none}</Muted>}
      {list.map(e => (
        <Pressable key={e.id} onPress={() => onPick(e.id)} accessibilityRole="button" accessibilityLabel={`${e.name}, ${t.muscle[e.muscleGroup]}`}
          style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10,
            backgroundColor: pressed ? c.input : c.card, borderColor: c.border, borderWidth: 1 })}>
          <Text style={{ color: c.text, fontSize: 17 }}>{e.name}</Text>
          <Text style={{ color: c.muted, fontSize: 14 }}>{t.muscle[e.muscleGroup]}{e.builtIn ? '' : ` · ${t.picker.customTag}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const c = useTheme();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <Screen title={t.picker.title} right={<Btn small kind="plain" label={t.common.cancel} onPress={onClose} />}>
          {visible && <ExerciseList onPick={onPick} />}
        </Screen>
      </SafeAreaView>
    </Modal>
  );
}

export function LibraryScreen() {
  const nav = useNav();
  return (
    <Screen title={t.tabs.library}>
      <ExerciseList onPick={id => nav.push({ name: 'exercise', id })} />
    </Screen>
  );
}
