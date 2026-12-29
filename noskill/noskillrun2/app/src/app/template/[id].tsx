import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { confirm } from '../../components/Dialog';
import { ExercisePicker } from '../../components/ExercisePicker';
import { Button, Card, Field, IconButton, Muted, Row, Screen } from '../../components/ui';
import { addTemplateExercise, createTemplate, duplicateTemplate, moveTemplateExercise, removeTemplateExercise, updateTemplateExercise } from '../../core/templates';
import type { Template } from '../../core/types';
import { kgToUnit, parseNumber, round, unitToKg } from '../../core/units';
import { t } from '../../i18n';
import { useExerciseName, useUnit } from '../../lib/hooks';
import { goBack } from '../../lib/nav';
import { beginWorkout } from '../../lib/startWorkout';
import { useData } from '../../store/data';
import { space, useTheme } from '../../theme';

function SmallNum({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <View style={{ flex: 1 }}>
      <Field
        label={label}
        value={text}
        keyboardType="decimal-pad"
        inputMode="decimal"
        onChangeText={(s) => {
          setText(s);
          onChange(parseNumber(s) ?? undefined);
        }}
      />
    </View>
  );
}

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const th = useTheme();
  const unit = useUnit();
  const name = useExerciseName();
  const existing = useData((s) => (id && id !== 'new' ? s.templates[id] : undefined));
  const [draft, setDraft] = useState<Template>(() => (existing && !existing.deleted ? existing : createTemplate('', Date.now())));
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isNew = !existing || existing.deleted;

  const save = () => {
    if (!draft.name.trim()) {
      setError(t('templates.nameRequired'));
      return false;
    }
    useData.getState().saveTemplate({ ...draft, name: draft.name.trim() });
    return true;
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? t('templates.new') : t('templates.edit') }} />
      <Field
        label={t('common.name')}
        placeholder={t('templates.namePlaceholder')}
        value={draft.name}
        onChangeText={(n) => {
          setDraft({ ...draft, name: n });
          setError(null);
        }}
        error={error}
        testID="template-name"
      />
      {draft.exercises.length === 0 ? <Muted>{t('templates.noExercises')}</Muted> : null}
      {draft.exercises.map((row, i) => {
        const exName = name(row.exerciseId);
        return (
          <Card key={row.id} style={{ gap: space.sm }}>
            <Row>
              <Text style={{ color: th.text, fontSize: 18, fontWeight: '700', flex: 1 }}>{exName}</Text>
              <IconButton icon="arrow-up" label={`${t('common.moveUp')}: ${exName}`} disabled={i === 0} onPress={() => setDraft(moveTemplateExercise(draft, row.id, -1))} />
              <IconButton icon="arrow-down" label={`${t('common.moveDown')}: ${exName}`} disabled={i === draft.exercises.length - 1} onPress={() => setDraft(moveTemplateExercise(draft, row.id, 1))} />
              <IconButton icon="close-circle-outline" color={th.danger} label={`${t('common.remove')}: ${exName}`} onPress={() => setDraft(removeTemplateExercise(draft, row.id))} />
            </Row>
            <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <SmallNum label={t('templates.plannedSets')} value={row.plannedSets} onChange={(v) => setDraft(updateTemplateExercise(draft, row.id, { plannedSets: v === undefined ? undefined : Math.max(1, Math.round(v)) }))} />
              <SmallNum label={`${t('templates.targetReps')} (${t('templates.optional')})`} value={row.targetReps} onChange={(v) => setDraft(updateTemplateExercise(draft, row.id, { targetReps: v === undefined ? undefined : Math.round(v) }))} />
              <SmallNum
                label={`${t('templates.targetWeight')} (${unit})`}
                value={row.targetWeightKg === undefined ? undefined : round(kgToUnit(row.targetWeightKg, unit), 2)}
                onChange={(v) => setDraft(updateTemplateExercise(draft, row.id, { targetWeightKg: v === undefined ? undefined : unitToKg(v, unit) }))}
              />
            </Row>
          </Card>
        );
      })}
      <Button kind="secondary" icon="add" title={t('workout.addExercise')} onPress={() => setPicking(true)} testID="template-add-exercise" />
      <Button
        icon="save-outline"
        title={t('common.save')}
        testID="template-save"
        onPress={() => {
          if (save()) goBack(router, '/templates');
        }}
      />
      <Button
        kind="secondary"
        icon="play"
        title={t('templates.startWorkout')}
        onPress={() => {
          if (save()) {
            goBack(router, '/templates');
            void beginWorkout(router, draft.id);
          }
        }}
      />
      {!isNew ? (
        <>
          <Button
            kind="secondary"
            icon="copy-outline"
            title={t('common.duplicate')}
            onPress={() => {
              useData.getState().saveTemplate(duplicateTemplate(draft, Date.now(), t('templates.copySuffix')));
              goBack(router, '/templates');
            }}
          />
          <Button
            kind="danger"
            icon="trash-outline"
            title={t('common.delete')}
            onPress={async () => {
              if (await confirm(t('templates.deleteConfirmTitle'), t('templates.deleteConfirm', { name: draft.name }), t('common.delete'))) {
                useData.getState().deleteTemplate(draft.id);
                goBack(router, '/templates');
              }
            }}
          />
        </>
      ) : null}
      <ExercisePicker visible={picking} onClose={() => setPicking(false)} onPick={(exId) => setDraft((d) => addTemplateExercise(d, exId))} />
    </Screen>
  );
}
