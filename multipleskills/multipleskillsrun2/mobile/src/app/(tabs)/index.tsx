import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Button, Card, confirm, IconButton, notify, Row, Screen, Text } from '@/components/ui';
import { useNow } from '@/components/useNow';
import { formatClock } from '@/core/workout';
import { t, tn } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

export default function TrainScreen() {
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const active = useApp((s) => s.activeWorkout);
  const startWorkout = useApp((s) => s.startWorkout);
  const deleteTemplate = useApp((s) => s.deleteTemplate);
  const duplicateTemplate = useApp((s) => s.duplicateTemplate);
  const now = useNow(1000, !!active);
  const templates = useMemo(() => Object.values(data.templates).sort((a, b) => a.name.localeCompare(b.name)), [data.templates]);

  function start(templateId?: string) {
    if (active) return notify(t('train.alreadyActive'));
    startWorkout(t('train.emptyWorkoutName'), templateId);
    router.push('/workout');
  }

  return (
    <Screen>
      {active ? (
        <Card style={{ borderColor: c.accent, borderWidth: 2 }} testID="active-banner">
          <Row>
            <Icon name="timer" color={c.text} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{t('train.resumeTitle')}</Text>
              <Text variant="muted">{active.name} · {formatClock(now - active.startedAt)}</Text>
            </View>
          </Row>
          <Button kind="primary" icon="play" title={t('train.resume')} onPress={() => router.push('/workout')} testID="resume-workout" />
        </Card>
      ) : (
        <Button kind="primary" icon="play" title={t('train.startEmpty')} onPress={() => start()} testID="start-empty" />
      )}

      <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
        <Text variant="heading">{t('train.templates')}</Text>
        <Button icon="add" kind="ghost" title={t('train.newTemplate')} onPress={() => router.push({ pathname: '/template/[id]', params: { id: 'new' } })} testID="new-template" />
      </Row>

      {templates.length === 0 ? <Text variant="muted">{t('train.noTemplates')}</Text> : null}

      {templates.map((tpl) => (
        <Card key={tpl.id} testID={`template-${tpl.name}`}>
          <View style={{ gap: 2 }}>
            <Text variant="heading">{tpl.name}</Text>
            <Text variant="small" numberOfLines={2}>
              {tn(tpl.exercises.length, 'train.exerciseCountOne', 'train.exerciseCount')}
              {tpl.exercises.length ? ' · ' + tpl.exercises.map((e) => exerciseById(data, e.exerciseId)?.name ?? t('exercise.unknown')).join(', ') : ''}
            </Text>
          </View>
          <Row>
            <Button kind="primary" icon="play" title={t('train.start')} onPress={() => start(tpl.id)} style={{ flex: 1 }} accessibilityLabel={`${t('train.start')}: ${tpl.name}`} testID={`start-template-${tpl.name}`} />
            <IconButton icon="edit" label={`${t('common.edit')}: ${tpl.name}`} onPress={() => router.push({ pathname: '/template/[id]', params: { id: tpl.id } })} testID={`edit-template-${tpl.name}`} />
            <IconButton icon="copy" label={`${t('train.duplicate')}: ${tpl.name}`} onPress={() => duplicateTemplate(tpl.id, t('train.copyName', { name: tpl.name }))} testID={`duplicate-template-${tpl.name}`} />
            <IconButton
              icon="trash"
              color={c.danger}
              label={`${t('common.delete')}: ${tpl.name}`}
              testID={`delete-template-${tpl.name}`}
              onPress={async () => {
                if (await confirm(t('train.deleteTemplateTitle'), t('train.deleteTemplateBody', { name: tpl.name }))) deleteTemplate(tpl.id);
              }}
            />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
