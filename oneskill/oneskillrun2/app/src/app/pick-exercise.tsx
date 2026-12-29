import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Chip, ChipRow, Field, IconButton, ListRow, Screen, T } from '@/components/ui';
import { useDataStore } from '@/state/dataStore';
import { useWorkoutStore } from '@/state/workoutStore';
import { allExercises, filterExercises } from '@/core/exerciseLibrary';
import { addTemplateExercise } from '@/core/templates';
import { addExercise } from '@/core/workout';
import { newId } from '@/core/id';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '@/core/types';
import { confirm } from '@/lib/dialogs';
import { fmt, s } from '@/i18n';
import { useTheme } from '@/theme';

/**
 * Exercise library (FR-1, FR-2): search by name, filter by muscle group, add custom.
 * target = workout | template | session | browse
 */
export default function PickExercise() {
  const { target, id } = useLocalSearchParams<{ target: string; id?: string }>();
  const router = useRouter();
  const t = useTheme();
  const custom = useDataStore((st) => st.data.exercises);
  const put = useDataStore((st) => st.put);
  const remove = useDataStore((st) => st.remove);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [creating, setCreating] = useState(false);
  const [newGroup, setNewGroup] = useState<MuscleGroup | null>(null);

  const list = useMemo(() => filterExercises(allExercises(custom), query, group), [custom, query, group]);
  const browse = target === 'browse';

  const select = (ex: Exercise) => {
    const now = Date.now();
    const data = useDataStore.getState().data;
    if (target === 'workout') {
      useWorkoutStore.getState().apply((sess, n) => addExercise(sess, ex.id, data.sessions, n));
    } else if (target === 'template' && id) {
      const tpl = data.templates[id];
      if (tpl) put('templates', addTemplateExercise(tpl, ex.id, now));
    } else if (target === 'session' && id) {
      const sess = data.sessions[id];
      if (sess) put('sessions', addExercise(sess, ex.id, data.sessions, now));
    } else {
      router.push({ pathname: '/exercise/[id]', params: { id: ex.id } });
      return;
    }
    router.back();
  };

  const createCustom = () => {
    const name = query.trim();
    const g = newGroup ?? group;
    if (!name || !g) return;
    const now = Date.now();
    const ex: Exercise = { id: newId(), name, muscleGroup: g, builtIn: false, createdAt: now, updatedAt: now };
    put('exercises', ex);
    setCreating(false);
    setQuery('');
    if (!browse) select(ex);
  };

  const exactExists = list.some((e) => e.name.toLowerCase() === query.trim().toLowerCase());

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title: browse ? s.picker.libraryTitle : s.picker.title }} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 0, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <Field placeholder={s.picker.searchPlaceholder} accessibilityLabel={s.common.search} value={query} onChangeText={setQuery} autoFocus={!browse} autoCorrect={false} />
            <ChipRow>
              <Chip label={s.common.all} selected={group === null} onPress={() => setGroup(null)} />
              {MUSCLE_GROUPS.map((g) => (
                <Chip key={g} label={s.muscle[g]} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />
              ))}
            </ChipRow>
            {query.trim() && !exactExists ? (
              creating ? (
                <Card>
                  <T kind="label">{fmt(s.picker.createCustom, { name: query.trim() })}</T>
                  <T kind="small">{s.picker.muscleGroup}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {MUSCLE_GROUPS.map((g) => (
                      <Chip key={g} label={s.muscle[g]} selected={(newGroup ?? group) === g} onPress={() => setNewGroup(g)} />
                    ))}
                  </View>
                  <Button title={s.common.save} disabled={!(newGroup ?? group)} onPress={createCustom} />
                </Card>
              ) : (
                <Button title={fmt(s.picker.createCustom, { name: query.trim() })} icon="add" variant="secondary" onPress={() => setCreating(true)} />
              )
            ) : null}
            {list.length === 0 ? <T kind="muted">{s.picker.noResults}</T> : null}
          </View>
        }
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={`${s.muscle[item.muscleGroup]}${item.builtIn ? '' : ` · ${s.picker.custom}`}`}
            onPress={() => select(item)}
            right={
              !item.builtIn && browse ? (
                <IconButton
                  icon="trash-outline"
                  color={t.danger}
                  label={`${s.common.delete} ${item.name}`}
                  onPress={async () => {
                    if (await confirm(s.picker.deleteCustomTitle, fmt(s.picker.deleteCustomMsg, { name: item.name }), s.common.delete)) remove('exercises', item.id);
                  }}
                />
              ) : undefined
            }
          />
        )}
      />
    </Screen>
  );
}
