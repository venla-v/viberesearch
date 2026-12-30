import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ExercisePicker } from '@/components/ExercisePicker';
import { NumberCell } from '@/components/NumberCell';
import { Button, Card, Field, IconButton, Row, Screen, Text } from '@/components/ui';
import { newId } from '@/core/ids';
import type { Template, TemplateExercise } from '@/core/types';
import { formatNumber, kgToUnit, parseDecimal, parseReps, unitToKg } from '@/core/units';
import { move } from '@/core/workout';
import { t } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const save = useApp((s) => s.saveTemplate);
  const unit = data.settings.settings.unit;
  const existing = id && id !== 'new' ? data.templates[id] : undefined;
  const [draft, setDraft] = useState<Template>(
    () => existing ?? { id: newId(), name: '', exercises: [], createdAt: Date.now(), updatedAt: Date.now() },
  );
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patchEx = (teId: string, patch: Partial<TemplateExercise>) =>
    setDraft((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === teId ? { ...e, ...patch } : e)) }));

  function submit() {
    if (!draft.name.trim()) return setError(t('template.needName'));
    if (!draft.exercises.length) return setError(t('template.needExercise'));
    save(draft);
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? t('template.editTitle') : t('template.newTitle') }} />
      <Field
        label={t('template.name')}
        placeholder={t('template.namePlaceholder')}
        value={draft.name}
        onChangeText={(name) => { setDraft((d) => ({ ...d, name })); setError(null); }}
        maxLength={60}
        testID="template-name"
      />
      {draft.exercises.length === 0 ? <Text variant="muted">{t('template.empty')}</Text> : null}
      {draft.exercises.map((te, i) => {
        const name = exerciseById(data, te.exerciseId)?.name ?? t('exercise.unknown');
        return (
          <Card key={te.id} testID={`template-exercise-${name}`}>
            <Row>
              <Text variant="label" style={{ flex: 1 }}>{i + 1}. {name}</Text>
              <IconButton icon="up" size={40} label={`${t('common.moveUp')}: ${name}`} disabled={i === 0} onPress={() => setDraft((d) => ({ ...d, exercises: move(d.exercises, i, -1) }))} />
              <IconButton icon="down" size={40} label={`${t('common.moveDown')}: ${name}`} disabled={i === draft.exercises.length - 1} onPress={() => setDraft((d) => ({ ...d, exercises: move(d.exercises, i, 1) }))} />
              <IconButton icon="trash" size={40} color={c.danger} label={`${t('common.remove')}: ${name}`} onPress={() => setDraft((d) => ({ ...d, exercises: d.exercises.filter((e) => e.id !== te.id) }))} />
            </Row>
            <Row style={{ gap: space.lg }}>
              <View style={{ gap: 4 }}>
                <Text variant="small">{t('template.plannedSets')}</Text>
                <NumberCell label={`${name}: ${t('template.plannedSets')}`} value={te.plannedSets ?? null} width={60} format={String}
                  parse={(s) => { const v = parseReps(s); return v && v <= 20 ? v : null; }} onChange={(v) => patchEx(te.id, { plannedSets: v ?? undefined })} />
              </View>
              <View style={{ gap: 4 }}>
                <Text variant="small">{t('template.targetReps')}</Text>
                <NumberCell label={`${name}: ${t('template.targetReps')} (${t('template.optional')})`} value={te.targetReps ?? null} width={60} format={String}
                  parse={parseReps} onChange={(v) => patchEx(te.id, { targetReps: v ?? undefined })} />
              </View>
              <View style={{ gap: 4 }}>
                <Text variant="small">{t('template.targetWeight', { unit })}</Text>
                <NumberCell label={`${name}: ${t('template.targetWeight', { unit })} (${t('template.optional')})`} value={te.targetWeightKg ?? null} decimal
                  format={(kg) => formatNumber(kgToUnit(kg, unit), 2)}
                  parse={(s) => { const v = parseDecimal(s); return v == null ? null : unitToKg(v, unit); }}
                  onChange={(v) => patchEx(te.id, { targetWeightKg: v ?? undefined })} />
              </View>
            </Row>
          </Card>
        );
      })}
      <Button icon="add" title={t('template.addExercise')} onPress={() => setPicking(true)} testID="template-add-exercise" />
      {error ? <Text role="alert" style={{ color: c.danger }}>{error}</Text> : null}
      <Button kind="primary" title={t('common.save')} onPress={submit} testID="template-save" />
      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(e) => setDraft((d) => ({ ...d, exercises: [...d.exercises, { id: newId(), exerciseId: e.id, plannedSets: 3 }] }))}
      />
    </Screen>
  );
}
