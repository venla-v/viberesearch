import { router, useLocalSearchParams } from 'expo-router';

import { fromDisplay, toDisplay } from '@/core/units';
import { move } from '@/core/workout';
import { t } from '@/i18n';
import { NumberField } from '@/number-field';
import { exerciseName, useStore } from '@/store';
import { useUnit } from '@/units';
import { Button, Card, IconButton, Input, Row, Screen, T } from '@/ui';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tpl = useStore((s) => s.templates.find((x) => x.id === id && !x.deleted));
  const save = useStore((s) => s.saveTemplate);
  const unit = useUnit();

  if (!tpl) return <Screen><T>{t('This template no longer exists.')}</T></Screen>;
  const setItems = (items: typeof tpl.items) => save({ ...tpl, items });
  const patch = (i: number, p: Partial<(typeof tpl.items)[number]>) => setItems(tpl.items.map((it, j) => (j === i ? { ...it, ...p } : it)));

  return (
    <Screen>
      <T kind="label">{t('Template name')}</T>
      <Input value={tpl.name} onChangeText={(name) => save({ ...tpl, name })} placeholder={t('e.g. Push day')} accessibilityLabel={t('Template name')} autoFocus={!tpl.name} />

      {tpl.items.length === 0 && <T kind="secondary">{t('Add the exercises you want to do in this workout.')}</T>}

      {tpl.items.map((it, i) => (
        <Card key={`${it.exerciseId}-${i}`}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T kind="heading" style={{ flexShrink: 1 }}>{exerciseName(it.exerciseId)}</T>
            <Row>
              <IconButton glyph="↑" label={t('Move {name} up', { name: exerciseName(it.exerciseId) })} disabled={i === 0} onPress={() => setItems(move(tpl.items, i, -1))} />
              <IconButton glyph="↓" label={t('Move {name} down', { name: exerciseName(it.exerciseId) })} disabled={i === tpl.items.length - 1} onPress={() => setItems(move(tpl.items, i, 1))} />
              <IconButton glyph="✕" label={t('Remove {name}', { name: exerciseName(it.exerciseId) })} onPress={() => setItems(tpl.items.filter((_, j) => j !== i))} />
            </Row>
          </Row>
          <Row>
            <T kind="label">{t('Sets')}</T>
            <NumberField decimals={false} label={t('Planned sets')} value={it.sets} placeholder="–" onChange={(v) => patch(i, { sets: v ? Math.min(v, 20) : undefined })} />
            <T kind="label">{t('Reps')}</T>
            <NumberField decimals={false} label={t('Target reps')} value={it.reps} placeholder="–" onChange={(v) => patch(i, { reps: v })} />
            <T kind="label">{unit}</T>
            <NumberField label={t('Target weight in {unit}', { unit })} value={it.weight == null ? undefined : toDisplay(it.weight, unit)} placeholder="–" onChange={(v) => patch(i, { weight: v == null ? undefined : fromDisplay(v, unit) })} />
          </Row>
        </Card>
      ))}

      <Button title={t('Add exercise')} onPress={() => router.push(`/pick?target=template:${tpl.id}`)} />
      <Button kind="primary" title={t('Done')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  );
}
