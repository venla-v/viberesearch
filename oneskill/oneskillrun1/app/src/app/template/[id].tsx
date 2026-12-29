import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { confirmDestructive, showDialog } from '../../components/Dialog';
import { ExercisePicker } from '../../components/ExercisePicker';
import { TOUCH, useTheme } from '../../components/theme';
import { Button, Card, ErrorText, Field, H2, IconButton, P, Row, Screen } from '../../components/ui';
import {
  addTemplateExercise,
  createTemplate,
  moveTemplateExercise,
  removeTemplateExercise,
  renameTemplate,
  updateTemplateExercise,
  validateTemplateName,
} from '../../core/templates';
import type { WorkoutTemplate } from '../../core/types';
import { formatWeight, parseDecimal, parseReps, unitToKg } from '../../core/units';
import { t } from '../../i18n';
import { deleteTemplate, saveTemplate, useExercises, useStore } from '../../state/store';

export default function TemplateEditor() {
  const th = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const existing = useStore((s) => s.templates.find((x) => x.id === id && !x.deleted));
  const unit = useStore((s) => s.settings.unit);
  const { byId } = useExercises();
  const [draft, setDraft] = useState<WorkoutTemplate | null>(() => (isNew ? createTemplate('') : existing ?? null));
  const [dirty, setDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!draft) {
    return (
      <Screen>
        <P>{t('template.notFound')}</P>
      </Screen>
    );
  }

  const change = (fn: (d: WorkoutTemplate) => WorkoutTemplate) => {
    setDraft((d) => (d ? fn(d) : d));
    setDirty(true);
    setError(null);
  };

  const save = () => {
    const nameErr = validateTemplateName(draft.name);
    if (nameErr) return setError(t(nameErr === 'empty' ? 'template.errorEmpty' : 'template.errorTooLong'));
    if (draft.exercises.length === 0) return setError(t('template.errorNoExercises'));
    saveTemplate({ ...draft, name: draft.name.trim() });
    setDirty(false);
    router.back();
  };

  const cancel = async () => {
    if (dirty) {
      const r = await showDialog(t('template.discardChangesTitle'), t('template.discardChangesMessage'), [
        { label: t('template.discard'), value: 'discard', variant: 'danger' },
        { label: t('common.cancel'), value: 'cancel', variant: 'secondary' },
      ]);
      if (r !== 'discard') return;
    }
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? t('template.newTitle') : t('template.editTitle') }} />
      <Field
        label={t('template.name')}
        placeholder={t('template.namePlaceholder')}
        value={draft.name}
        onChangeText={(v) => change((d) => renameTemplate(d, v))}
        maxLength={60}
        autoFocus={isNew}
        testID="template-name"
      />
      <H2>{t('template.exercises')}</H2>
      {draft.exercises.map((item, i) => {
        const name = byId.get(item.exerciseId)?.name ?? t('common.unknownExercise');
        return (
          <Card key={item.id}>
            <Row>
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700', flex: 1 }}>
                {i + 1}. {name}
              </Text>
              <IconButton icon="chevron-up" label={`${t('common.moveUp')}: ${name}`} disabled={i === 0} onPress={() => change((d) => moveTemplateExercise(d, i, i - 1))} />
              <IconButton
                icon="chevron-down"
                label={`${t('common.moveDown')}: ${name}`}
                disabled={i === draft.exercises.length - 1}
                onPress={() => change((d) => moveTemplateExercise(d, i, i + 1))}
              />
              <IconButton icon="trash-outline" color={th.danger} label={`${t('common.remove')}: ${name}`} onPress={() => change((d) => removeTemplateExercise(d, item.id))} />
            </Row>
            <Row style={{ marginTop: 6, flexWrap: 'wrap' }}>
              <View style={{ marginRight: 16 }}>
                <Text style={{ color: th.textMuted, fontSize: 13, fontWeight: '600' }}>{t('template.plannedSets')}</Text>
                <Row>
                  <IconButton
                    icon="remove-circle-outline"
                    label={`${t('template.decreaseSets')}: ${name}`}
                    disabled={(item.plannedSets ?? 1) <= 1}
                    onPress={() => change((d) => updateTemplateExercise(d, item.id, { plannedSets: Math.max(1, (item.plannedSets ?? 1) - 1) }))}
                  />
                  <Text style={{ color: th.text, fontSize: 20, fontWeight: '700', minWidth: 28, textAlign: 'center' }} accessibilityLabel={`${t('template.plannedSets')}: ${item.plannedSets ?? 1}`}>
                    {item.plannedSets ?? 1}
                  </Text>
                  <IconButton
                    icon="add-circle-outline"
                    label={`${t('template.increaseSets')}: ${name}`}
                    disabled={(item.plannedSets ?? 1) >= 20}
                    onPress={() => change((d) => updateTemplateExercise(d, item.id, { plannedSets: Math.min(20, (item.plannedSets ?? 1) + 1) }))}
                  />
                </Row>
              </View>
              <SmallNumber
                label={t('template.targetReps')}
                a11yName={name}
                initial={item.targetReps != null ? String(item.targetReps) : ''}
                integer
                onValue={(v) => change((d) => updateTemplateExercise(d, item.id, { targetReps: v ?? undefined }))}
              />
              <SmallNumber
                label={t('template.targetWeight', { unit })}
                a11yName={name}
                initial={item.targetWeightKg != null ? formatWeight(item.targetWeightKg, unit, false) : ''}
                onValue={(v) => change((d) => updateTemplateExercise(d, item.id, { targetWeightKg: v == null ? undefined : unitToKg(v, unit) }))}
              />
            </Row>
          </Card>
        );
      })}
      <Button variant="secondary" icon="add" label={t('template.addExercises')} onPress={() => setPickerOpen(true)} testID="template-add-exercises" />
      {error && <ErrorText>{error}</ErrorText>}
      <Button icon="checkmark" label={t('common.save')} onPress={save} testID="template-save" />
      <Button variant="ghost" label={t('common.cancel')} onPress={cancel} />
      {!isNew && (
        <Button
          variant="ghost"
          icon="trash-outline"
          label={t('common.delete')}
          onPress={async () => {
            if (await confirmDestructive(t('home.deleteTemplateTitle'), t('home.deleteTemplateMessage', { name: draft.name }), t('common.delete'))) {
              deleteTemplate(draft.id);
              router.back();
            }
          }}
        />
      )}
      <ExercisePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(ids) => {
          setPickerOpen(false);
          change((d) => ids.reduce((acc, exId) => addTemplateExercise(acc, exId), d));
        }}
      />
    </Screen>
  );
}

function SmallNumber({
  label,
  a11yName,
  initial,
  integer,
  onValue,
}: {
  label: string;
  a11yName: string;
  initial: string;
  integer?: boolean;
  onValue: (v: number | null) => void;
}) {
  const th = useTheme();
  const [text, setText] = useState(initial);
  return (
    <View style={{ marginRight: 12, width: 120 }}>
      <Text style={{ color: th.textMuted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <TextInput
        value={text}
        onChangeText={(v) => {
          setText(v);
          const n = integer ? parseReps(v) : parseDecimal(v);
          if (v.trim() === '' || n != null) onValue(n);
        }}
        keyboardType={integer ? 'number-pad' : 'decimal-pad'}
        inputMode={integer ? 'numeric' : 'decimal'}
        accessibilityLabel={`${label}: ${a11yName}`}
        placeholder="–"
        placeholderTextColor={th.textMuted}
        style={{ minHeight: TOUCH, borderWidth: 1.5, borderRadius: 10, borderColor: th.border, color: th.text, backgroundColor: th.inputBg, fontSize: 18, textAlign: 'center', marginTop: 2 }}
      />
    </View>
  );
}
