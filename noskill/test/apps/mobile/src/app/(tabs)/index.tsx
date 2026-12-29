import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Card, Empty, H2, ListItem, PromptModal, Screen } from '../../components/ui';
import { useApp, useData } from '../../lib/AppContext';
import { fmtTime } from '../../lib/format';

export default function WorkoutHome() {
  const { t } = useTranslation();
  const { mutate } = useApp();
  const { data } = useData(async (s) => ({ active: await s.getActiveWorkout(), templates: await s.listTemplates() }));
  const [naming, setNaming] = useState(false);

  async function start(templateId: string | null) {
    const go = async () => {
      const id = await mutate((s) => s.startWorkout({ templateId, name: t('workout.emptyName') }));
      router.push(`/workout/${id}`);
    };
    if (data?.active) {
      Alert.alert(t('home.activeExistsTitle'), t('home.activeExistsBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('home.resume'), onPress: () => router.push(`/workout/${data.active!.id}`) },
        {
          text: t('home.discardAndStart'),
          style: 'destructive',
          onPress: async () => {
            await mutate((s) => s.deleteWorkout(data.active!.id));
            await go();
          },
        },
      ]);
      return;
    }
    await go();
  }

  async function createTemplate(name: string) {
    if (!name.trim()) return;
    setNaming(false);
    const id = await mutate((s) => s.createTemplate(name));
    router.push(`/template/${id}`);
  }

  return (
    <Screen>
      {data?.active ? (
        <Card>
          <H2>{t('home.inProgress')}</H2>
          <Body>
            {t('home.startedAt', { name: data.active.name, time: fmtTime(data.active.startedAt) })}
          </Body>
          <Button large title={t('home.resume')} onPress={() => router.push(`/workout/${data.active!.id}`)} />
        </Card>
      ) : null}

      <Button large title={t('home.startEmpty')} variant={data?.active ? 'secondary' : 'primary'} onPress={() => start(null)} />

      <H2>{t('home.templates')}</H2>
      {data && data.templates.length === 0 ? <Empty title={t('home.noTemplates')} hint={t('home.noTemplatesHint')} /> : null}
      {data?.templates.map((tpl) => (
        <ListItem
          key={tpl.id}
          title={tpl.name}
          subtitle={t('home.exerciseCount', { count: tpl.exerciseCount })}
          onPress={() => router.push(`/template/${tpl.id}`)}
          accessibilityHint={t('home.editTemplateHint')}
          right={<Button title={t('home.start')} onPress={() => start(tpl.id)} accessibilityLabel={t('home.startNamed', { name: tpl.name })} />}
        />
      ))}
      <Button title={t('home.newTemplate')} variant="secondary" icon="＋" onPress={() => setNaming(true)} />
      <PromptModal
        visible={naming}
        title={t('home.newTemplate')}
        label={t('template.name')}
        confirmLabel={t('common.create')}
        onCancel={() => setNaming(false)}
        onSubmit={createTemplate}
      />
    </Screen>
  );
}
