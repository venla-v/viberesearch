import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { CustomExerciseForm, MuscleFilter } from '../../components/ExercisePicker';
import { Button, Card, Field } from '../../components/ui';
import { searchExercises } from '../../core/library';
import type { MuscleGroup } from '../../core/types';
import { t } from '../../i18n';
import { useExercises } from '../../state/store';
import { MIN_TOUCH, useTheme } from '../../theme';

/** FR-1, FR-2: browse, search and filter the library; add custom exercises. */
export default function Exercises() {
  const th = useTheme();
  const { list } = useExercises();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [creating, setCreating] = useState(false);
  const results = useMemo(() => searchExercises(list, q, group), [list, q, group]);

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
      data={creating ? [] : results}
      keyExtractor={(e) => e.id}
      ListHeaderComponent={
        creating ? (
          <Card>
            <CustomExerciseForm initialName={q} onCreated={() => setCreating(false)} onCancel={() => setCreating(false)} />
          </Card>
        ) : (
          <View>
            <Button title={t('exercises.newExercise')} variant="secondary" onPress={() => setCreating(true)} style={{ marginBottom: 12 }} />
            <Field label={t('common.search')} placeholder={t('picker.searchPlaceholder')} value={q} onChangeText={setQ} autoCorrect={false} />
            <MuscleFilter value={group} onChange={setGroup} />
          </View>
        )
      }
      ListEmptyComponent={creating ? undefined : <Text style={{ color: th.textMuted }}>{t('picker.noResults')}</Text>}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push(`/exercise/${item.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${t(`muscle.${item.muscleGroup}`)}${item.builtIn ? '' : `, ${t('exercises.custom')}`}`}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH + 8,
            justifyContent: 'center',
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderWidth: 1,
            borderColor: th.border,
            borderRadius: 10,
            marginBottom: 6,
            backgroundColor: pressed ? th.cardAlt : th.card,
          })}
        >
          <Text style={{ color: th.text, fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
          <Text style={{ color: th.textMuted, fontSize: 13 }}>
            {t(`muscle.${item.muscleGroup}`)} · {t(`equipment.${item.equipment}`)}
            {item.builtIn ? '' : ` · ${t('exercises.custom')}`}
          </Text>
        </Pressable>
      )}
    />
  );
}
