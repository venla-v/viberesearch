import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { t } from '@/i18n';
import type { Template, TemplateExercise } from '@/lib/types';
import { formatWeight, fromDisplay, parseNumber } from '@/lib/units';
import { move } from '@/lib/workout';
import { deleteTemplate, saveTemplate } from '@/store/actions';
import { exerciseById, getState, useStore } from '@/store/store';
import { Button, Card, IconButton, Input, NumberField, Row, Screen, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { startWorkoutAndOpen } from '@/ui/hooks';
import { useColors } from '@/ui/theme';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tp = useStore((s) => s.templates[id]);
  const unit = useStore((s) => s.settings.unit);
  const c = useColors();

  // A brand-new template left completely empty is not kept.
  useEffect(() => () => {
    const cur = getState().templates[id];
    if (cur && !cur.deleted && !cur.name.trim() && cur.exercises.length === 0) deleteTemplate(id);
  }, [id]);

  if (!tp || tp.deleted) return <Screen><T v="muted">{t('history.notFound')}</T></Screen>;

  const save = (patch: Partial<Template>) => saveTemplate({ ...getState().templates[id], ...patch });
  const setEx = (i: number, patch: Partial<TemplateExercise>) =>
    save({ exercises: tp.exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  return (
    <Screen>
      <Input label={t('templates.name')} placeholder={t('templates.namePlaceholder')} value={tp.name}
        onChangeText={(name) => save({ name })} testID="template-name" />
      {tp.exercises.length === 0 && <T v="muted">{t('templates.noExercises')}</T>}
      {tp.exercises.map((e, i) => {
        const name = exerciseById(e.exerciseId)?.name ?? t('common.unknownExercise');
        return (
          <Card key={`${e.exerciseId}-${i}`}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <T v="h2" style={{ flexShrink: 1 }}>{name}</T>
              <Row style={{ flexWrap: 'nowrap', gap: 4 }}>
                {i > 0 && <IconButton icon="arrow-up" label={t('common.moveUp', { name })} onPress={() => save({ exercises: move(tp.exercises, i, -1) })} />}
                {i < tp.exercises.length - 1 && <IconButton icon="arrow-down" label={t('common.moveDown', { name })} onPress={() => save({ exercises: move(tp.exercises, i, 1) })} />}
                <IconButton icon="trash-outline" color={c.danger} label={t('common.remove', { name })} onPress={() => save({ exercises: tp.exercises.filter((_, j) => j !== i) })} />
              </Row>
            </Row>
            <Row>
              <T v="label">{t('templates.sets')}</T>
              <NumberField label={`${t('templates.sets')} ${name}`} decimals={false} width={56} value={String(e.sets)}
                onChange={(s) => { const v = parseNumber(s); if (v != null && v >= 1) setEx(i, { sets: Math.min(20, Math.round(v)) }); }} />
              <T v="label">{t('templates.targetReps')}</T>
              <NumberField label={`${t('templates.targetReps')} ${name}`} decimals={false} width={56} value={e.reps == null ? '' : String(e.reps)}
                onChange={(s) => { const v = parseNumber(s); setEx(i, { reps: v == null ? undefined : Math.round(v) }); }} />
              <T v="label">{t('templates.targetWeight', { unit })}</T>
              <NumberField label={`${t('templates.targetWeight', { unit })} ${name}`} value={formatWeight(e.weight, unit)}
                onChange={(s) => { const v = parseNumber(s); setEx(i, { weight: v == null ? undefined : fromDisplay(v, unit) }); }} />
            </Row>
          </Card>
        );
      })}
      <Button icon="add" label={t('workout.addExercise')} onPress={() => router.push({ pathname: '/pick-exercise', params: { target: `template:${id}` } })} testID="template-add-exercise" />
      <Button v="primary" icon="play" label={t('templates.start')} disabled={!tp.exercises.length} onPress={() => startWorkoutAndOpen(id)} />
      <Button v="danger" icon="trash-outline" label={t('common.delete')}
        onPress={async () => { if (await confirm(t('templates.deleteConfirm', { name: tp.name || t('templates.untitled') }))) { deleteTemplate(id); router.back(); } }} />
    </Screen>
  );
}
