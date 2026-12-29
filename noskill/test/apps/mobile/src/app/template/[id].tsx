import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { parseNumberInput, unitToKg, displayWeight } from '@gym/core';
import { Body, Button, Card, Empty, Field, H2, PromptModal, Row, Screen } from '../../components/ui';
import { useApp, useData } from '../../lib/AppContext';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { mutate, settings } = useApp();
  const unit = settings.units;
  const { data: tpl } = useData((s) => s.getTemplate(id), [id]);
  const [renaming, setRenaming] = useState(false);

  if (tpl === null) return <Screen><Empty title={t('template.notFound')} /></Screen>;
  if (!tpl) return null;

  const move = (index: number, dir: -1 | 1) => {
    const ids = tpl.exercises.map((e) => e.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    void mutate((s) => s.reorderTemplateExercises(tpl.id, ids));
  };

  const setNumber = (teId: string, key: 'plannedSets' | 'targetReps' | 'targetWeightKg', text: string) => {
    const n = parseNumberInput(text);
    if (key === 'plannedSets') {
      if (n === null || !Number.isInteger(n) || n < 1 || n > 50) return;
      void mutate((s) => s.updateTemplateExercise(teId, { plannedSets: n }));
    } else if (key === 'targetReps') {
      if (n !== null && !Number.isInteger(n)) return;
      void mutate((s) => s.updateTemplateExercise(teId, { targetReps: n }));
    } else {
      void mutate((s) => s.updateTemplateExercise(teId, { targetWeightKg: n === null ? null : unitToKg(n, unit) }));
    }
  };

  const remove = () =>
    Alert.alert(t('template.deleteTitle'), t('template.deleteBody', { name: tpl.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await mutate((s) => s.deleteTemplate(tpl.id));
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: tpl.name }} />
      <Row>
        <Button title={t('template.rename')} variant="secondary" onPress={() => setRenaming(true)} />
        <Button
          title={t('template.duplicate')}
          variant="secondary"
          onPress={async () => {
            const copy = await mutate((s) => s.duplicateTemplate(tpl.id, t('template.copySuffix')));
            router.replace(`/template/${copy}`);
          }}
        />
        <Button title={t('common.delete')} variant="danger" onPress={remove} />
      </Row>

      <H2>{t('template.exercises')}</H2>
      {tpl.exercises.length === 0 ? <Empty title={t('template.noExercises')} hint={t('template.noExercisesHint')} /> : null}
      {tpl.exercises.map((e, i) => (
        <Card key={e.id}>
          <Body style={{ fontWeight: '700', fontSize: 18 }}>
            {i + 1}. {e.exercise.name}
          </Body>
          <Row>
            <View style={{ flex: 1, minWidth: 80 }}>
              <Field
                label={t('template.sets')}
                keyboardType="number-pad"
                defaultValue={String(e.plannedSets)}
                onEndEditing={(ev) => setNumber(e.id, 'plannedSets', ev.nativeEvent.text)}
              />
            </View>
            <View style={{ flex: 1, minWidth: 80 }}>
              <Field
                label={t('template.targetReps')}
                keyboardType="number-pad"
                placeholder="–"
                defaultValue={e.targetReps === null ? '' : String(e.targetReps)}
                onEndEditing={(ev) => setNumber(e.id, 'targetReps', ev.nativeEvent.text)}
              />
            </View>
            <View style={{ flex: 1, minWidth: 80 }}>
              <Field
                label={t('template.targetWeight', { unit })}
                keyboardType="decimal-pad"
                placeholder="–"
                defaultValue={e.targetWeightKg === null ? '' : String(displayWeight(e.targetWeightKg, unit))}
                onEndEditing={(ev) => setNumber(e.id, 'targetWeightKg', ev.nativeEvent.text)}
              />
            </View>
          </Row>
          <Row>
            <Button title="↑" variant="secondary" disabled={i === 0} accessibilityLabel={t('common.moveUpNamed', { name: e.exercise.name })} onPress={() => move(i, -1)} />
            <Button
              title="↓"
              variant="secondary"
              disabled={i === tpl.exercises.length - 1}
              accessibilityLabel={t('common.moveDownNamed', { name: e.exercise.name })}
              onPress={() => move(i, 1)}
            />
            <Button
              title={t('common.remove')}
              variant="ghost"
              accessibilityLabel={t('common.removeNamed', { name: e.exercise.name })}
              onPress={() => mutate((s) => s.removeTemplateExercise(e.id))}
            />
          </Row>
        </Card>
      ))}
      <Button large title={t('template.addExercise')} icon="＋" onPress={() => router.push({ pathname: '/exercise-picker', params: { target: 'template', id: tpl.id } })} />
      <PromptModal
        visible={renaming}
        title={t('template.rename')}
        label={t('template.name')}
        initial={tpl.name}
        confirmLabel={t('common.save')}
        onCancel={() => setRenaming(false)}
        onSubmit={async (name) => {
          if (!name.trim()) return;
          setRenaming(false);
          await mutate((s) => s.renameTemplate(tpl.id, name));
        }}
      />
    </Screen>
  );
}
