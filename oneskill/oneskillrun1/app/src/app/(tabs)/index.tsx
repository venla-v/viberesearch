import { router } from 'expo-router';
import React from 'react';
import { useNow } from '../../lib/useNow';
import { Text, View } from 'react-native';
import { confirmDestructive, showToast } from '../../components/Dialog';
import { useTheme } from '../../components/theme';
import { Button, Card, H2, IconButton, P, Row, Screen } from '../../components/ui';
import { duplicateTemplate } from '../../core/templates';
import { formatClock } from '../../core/workout';
import { t } from '../../i18n';
import { startWorkout } from '../../lib/startWorkout';
import { deleteTemplate, saveTemplate, useExercises, useStore, useTemplates } from '../../state/store';

function ActiveBanner() {
  const th = useTheme();
  const active = useStore((s) => s.active);
  const now = useNow(1000, !!active);
  if (!active) return null;
  return (
    <Card highlight>
      <Text style={{ color: th.text, fontSize: 18, fontWeight: '800' }}>{t('home.resumeTitle')}</Text>
      <P>
        {active.name} · {formatClock(now - active.startedAt)}
      </P>
      <Button icon="play" label={t('home.resume')} onPress={() => router.push('/workout')} testID="resume-workout" />
    </Card>
  );
}

export default function WorkoutHome() {
  const th = useTheme();
  const templates = useTemplates();
  const { byId } = useExercises();

  return (
    <Screen>
      <ActiveBanner />
      <Button icon="add-circle" label={t('home.startEmpty')} onPress={() => startWorkout()} testID="start-empty" />

      <Row style={{ marginTop: 20, marginBottom: 6, justifyContent: 'space-between' }}>
        <H2 style={{ marginBottom: 0 }}>{t('home.templates')}</H2>
        <Button compact variant="secondary" icon="add" label={t('home.newTemplate')} onPress={() => router.push('/template/new')} testID="new-template" />
      </Row>

      {templates.length === 0 && (
        <Card>
          <P muted>{t('home.noTemplates')}</P>
        </Card>
      )}

      {templates.map((tpl) => {
        const names = tpl.exercises.map((e) => byId.get(e.exerciseId)?.name ?? t('common.unknownExercise'));
        return (
          <Card key={tpl.id}>
            <Text accessibilityRole="header" style={{ color: th.text, fontSize: 19, fontWeight: '700' }}>
              {tpl.name}
            </Text>
            <P muted numberOfLines={2} style={{ marginBottom: 6 }}>
              {(names.length === 1 ? t('home.exerciseCountOne') : t('home.exerciseCount', { count: names.length })) + (names.length ? ` · ${names.join(', ')}` : '')}
            </P>
            <Row>
              <Button icon="play" label={t('home.start')} onPress={() => startWorkout(tpl)} style={{ flex: 1, marginRight: 4 }} accessibilityLabel={`${t('home.start')}: ${tpl.name}`} />
              <IconButton icon="create-outline" label={`${t('common.edit')}: ${tpl.name}`} onPress={() => router.push(`/template/${tpl.id}`)} />
              <IconButton
                icon="copy-outline"
                label={`${t('home.duplicate')}: ${tpl.name}`}
                onPress={() => {
                  const copy = duplicateTemplate(tpl, t('home.copyName', { name: tpl.name }));
                  saveTemplate(copy);
                  showToast(copy.name);
                }}
              />
              <IconButton
                icon="trash-outline"
                color={th.danger}
                label={`${t('common.delete')}: ${tpl.name}`}
                onPress={async () => {
                  if (await confirmDestructive(t('home.deleteTemplateTitle'), t('home.deleteTemplateMessage', { name: tpl.name }), t('common.delete'))) {
                    deleteTemplate(tpl.id);
                  }
                }}
              />
            </Row>
          </Card>
        );
      })}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
