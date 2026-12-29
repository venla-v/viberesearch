import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { confirm } from '../components/Dialog';
import { ExerciseBrowser, useExerciseList } from '../components/ExercisePicker';
import { Banner, Button, Card, Chip, Field, H2, IconButton } from '../components/ui';
import { validateExerciseName } from '../core/exercises';
import type { MuscleGroup } from '../core/types';
import { MUSCLE_GROUPS } from '../core/types';
import { t } from '../i18n';
import { useData } from '../store/data';
import { space, useTheme } from '../theme';

function AddCustom({ onDone }: { onDone: () => void }) {
  const list = useExerciseList();
  const [name, setName] = useState('');
  const [group, setGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <H2>{t('exercises.addCustom')}</H2>
      <Field label={t('common.name')} value={name} onChangeText={setName} error={error} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel={t('exercises.muscleGroup')}>
        {MUSCLE_GROUPS.map((g) => (
          <Chip key={g} label={t(`muscle.${g}`)} selected={group === g} onPress={() => setGroup(g)} />
        ))}
      </View>
      <Field label={t('exercises.equipment')} value={equipment} onChangeText={setEquipment} />
      <Button
        title={t('common.save')}
        onPress={() => {
          const v = validateExerciseName(name, list);
          if (v) {
            setError(t(v === 'empty' ? 'exercises.nameEmpty' : 'exercises.nameDuplicate'));
            return;
          }
          useData.getState().addCustomExercise(name, group, equipment);
          onDone();
        }}
      />
      <Button kind="ghost" title={t('common.cancel')} onPress={onDone} />
    </Card>
  );
}

export default function ExercisesScreen() {
  const router = useRouter();
  const th = useTheme();
  const [adding, setAdding] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <View style={{ flex: 1, padding: space.lg, gap: space.md, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        {adding ? <AddCustom onDone={() => setAdding(false)} /> : <Button icon="add" title={t('exercises.addCustom')} onPress={() => setAdding(true)} />}
        <Banner kind="info">{t('exercises.title')}: {useExerciseList().length}</Banner>
        <ExerciseBrowser
          onSelect={(e) => router.push({ pathname: '/exercise/[id]', params: { id: e.id } })}
          renderRight={(e) =>
            e.builtIn ? null : (
              <IconButton
                icon="trash-outline"
                color={th.danger}
                label={`${t('common.delete')} ${e.name}`}
                onPress={async () => {
                  if (await confirm(t('exercises.deleteConfirmTitle'), t('exercises.deleteConfirm', { name: e.name }), t('common.delete')))
                    useData.getState().deleteCustomExercise(e.id);
                }}
              />
            )
          }
        />
      </View>
    </View>
  );
}
