// Exercise library: search by name, filter by muscle group (FR-1), create
// custom exercises (FR-2) and pick exercises for a workout or template.
//
// Route params: target = 'active' | 'template:<id>' | 'past:<id>' | undefined (browse).

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useDialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Button, Chip, Field, IconButton, T } from '../components/ui';
import { allExercises, searchExercises } from '../core/exerciseLibrary';
import { recentlyUsedExerciseIds } from '../core/history';
import { addTemplateExercise } from '../core/templates';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../core/types';
import { addExercise } from '../core/workout';
import { t } from '../i18n';
import { archiveCustomExercise, updateActive, updatePastWorkout, updateTemplate } from '../store/actions';
import { getState, useAppState } from '../store/store';
import { radius, spacing, TOUCH, useTheme } from '../theme/theme';

export default function ExercisesScreen() {
  const { target, q } = useLocalSearchParams<{ target?: string; q?: string }>();
  const custom = useAppState((d) => d.exercises);
  const workouts = useAppState((d) => d.workouts);
  const [query, setQuery] = useState(q ?? '');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const c = useTheme();
  const dialog = useDialog();
  const picking = !!target;

  const list = useMemo(() => {
    const results = searchExercises(allExercises(custom), query, group);
    if (query || group) return results;
    // Recently used first when not searching: fewer taps for regulars.
    const recent = recentlyUsedExerciseIds(workouts).slice(0, 5);
    const byId = new Map(results.map((e) => [e.id, e]));
    const top = recent.map((id) => byId.get(id)).filter((e): e is Exercise => !!e);
    return [...top, ...results.filter((e) => !recent.includes(e.id))];
  }, [custom, workouts, query, group]);

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function commit() {
    const ids = selected;
    if (target === 'active') {
      updateActive((w, at) => ids.reduce((acc, id) => addExercise(acc, id, getState().workouts, at), w));
    } else if (target?.startsWith('template:')) {
      const id = target.slice('template:'.length);
      updateTemplate(id, (tpl, at) => ids.reduce((acc, ex) => addTemplateExercise(acc, ex, at), tpl));
    } else if (target?.startsWith('past:')) {
      const id = target.slice('past:'.length);
      updatePastWorkout(id, (w, at) => ids.reduce((acc, ex) => addExercise(acc, ex, getState().workouts, at), w));
    }
    router.back();
  }

  async function archive(e: Exercise) {
    const ok = await dialog.confirm({
      title: t('exercises.archiveTitle', { name: e.name }),
      message: t('exercises.archiveMessage'),
      confirmLabel: t('common.remove'),
      destructive: true,
    });
    if (ok) archiveCustomExercise(e.id);
  }

  const header = (
    <View style={styles.header}>
      <Field
        label={t('common.search')}
        placeholder={t('exercises.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        testID="exercise-search"
      />
      <View style={styles.chips} accessibilityLabel={t('exercises.muscleGroup')}>
        <Chip label={t('common.all')} selected={group === null} onPress={() => setGroup(null)} />
        {MUSCLE_GROUPS.map((g) => (
          <Chip
            key={g}
            label={t(`muscle.${g}`)}
            selected={group === g}
            onPress={() => setGroup(group === g ? null : g)}
          />
        ))}
      </View>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ title: picking ? t('exercises.pickTitle') : t('exercises.title') }} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<T variant="muted">{t('exercises.noResults')}</T>}
        ListFooterComponent={
          <Button
            label={t('exercises.createCustom')}
            icon="plus"
            variant="secondary"
            onPress={() => router.push({ pathname: '/exercise-new', params: { name: query } })}
            style={styles.footerButton}
          />
        }
        renderItem={({ item }) => {
          const index = selected.indexOf(item.id);
          const isSel = index >= 0;
          const meta = `${t(`muscle.${item.muscleGroup}`)} · ${t(`equipment.${item.equipment}`)}${item.builtIn ? '' : ` · ${t('exercises.custom')}`}`;
          return (
            <View
              style={[
                styles.item,
                { backgroundColor: isSel ? c.primarySoft : c.surface, borderColor: isSel ? c.primary : c.border },
              ]}
            >
              <Pressable
                style={styles.itemPress}
                onPress={() =>
                  picking ? toggle(item.id) : router.push({ pathname: '/exercise/[id]', params: { id: item.id } })
                }
                accessibilityRole={picking ? 'checkbox' : 'button'}
                accessibilityState={picking ? { checked: isSel } : undefined}
                accessibilityLabel={`${item.name}, ${meta}`}
                testID={`exercise-${item.id}`}
              >
                <View style={styles.flex}>
                  <T style={styles.bold}>{item.name}</T>
                  <T variant="small">{meta}</T>
                </View>
                {picking ? (
                  <View
                    style={[
                      styles.box,
                      {
                        borderColor: isSel ? c.primary : c.textMuted,
                        backgroundColor: isSel ? c.primary : 'transparent',
                      },
                    ]}
                  >
                    {isSel ? (
                      <T variant="label" color={c.onPrimary}>
                        {String(index + 1)}
                      </T>
                    ) : null}
                  </View>
                ) : (
                  <Icon name="chevron" color={c.textMuted} size={18} />
                )}
              </Pressable>
              {!item.builtIn && !picking ? (
                <IconButton
                  icon="trash"
                  label={`${t('exercises.archive')}: ${item.name}`}
                  onPress={() => archive(item)}
                  color={c.danger}
                />
              ) : null}
            </View>
          );
        }}
      />
      {picking ? (
        <View style={[styles.bottom, { backgroundColor: c.surface, borderTopColor: c.border }]}>
          <Button
            label={t('exercises.addSelected', { count: selected.length })}
            icon="plus"
            disabled={selected.length === 0}
            onPress={commit}
            testID="add-selected"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  content: { padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md },
  itemPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  box: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  footerButton: { marginTop: spacing.md },
  bottom: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, minHeight: TOUCH },
});
