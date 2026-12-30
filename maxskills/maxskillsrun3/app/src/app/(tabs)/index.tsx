import { router } from 'expo-router';

import { confirm } from '@/confirm';
import { newId } from '@/core/workout';
import { t } from '@/i18n';
import { exerciseName, useStore } from '@/store';
import { Button, Card, Row, Screen, T } from '@/ui';

export default function WorkoutTab() {
  const active = useStore((s) => s.active);
  const templates = useStore((s) => s.templates).filter((x) => !x.deleted);
  const { start, deleteTemplate, duplicateTemplate, saveTemplate } = useStore.getState();

  const begin = async (templateId: string | null) => {
    if (active && !(await confirm(t('Workout in progress'), t('Starting a new workout discards the one in progress.'), t('Discard and start')))) return;
    start(templateId);
    router.push('/workout');
  };

  const newTemplate = () => {
    const id = newId();
    saveTemplate({ id, name: '', items: [], updatedAt: Date.now() });
    router.push(`/template/${id}`);
  };

  return (
    <Screen>
      {active ? (
        <Card>
          <T kind="heading">{t('Workout in progress')}</T>
          <T kind="secondary">{active.name} · {t('started {time}', { time: new Date(active.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</T>
          <Button kind="primary" title={t('Resume workout')} onPress={() => router.push('/workout')} />
        </Card>
      ) : (
        <Button kind="primary" title={t('Start empty workout')} onPress={() => begin(null)} />
      )}

      <Row style={{ justifyContent: 'space-between' }}>
        <T kind="title">{t('Templates')}</T>
        <Button small title={t('New template')} onPress={newTemplate} />
      </Row>

      {templates.length === 0 && (
        <T kind="secondary">{t('A template is a saved list of exercises. Create one to start the same workout again with one tap.')}</T>
      )}

      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <T kind="heading">{tpl.name || t('Untitled template')}</T>
          <T kind="secondary" numberOfLines={2}>
            {tpl.items.length ? tpl.items.map((i) => exerciseName(i.exerciseId)).join(', ') : t('No exercises yet')}
          </T>
          <Row>
            <Button small kind="primary" title={t('Start')} onPress={() => begin(tpl.id)} accessibilityLabel={t('Start {name}', { name: tpl.name })} />
            <Button small title={t('Edit')} onPress={() => router.push(`/template/${tpl.id}`)} accessibilityLabel={t('Edit {name}', { name: tpl.name })} />
            <Button small title={t('Duplicate')} onPress={() => duplicateTemplate(tpl.id)} accessibilityLabel={t('Duplicate {name}', { name: tpl.name })} />
            <Button
              small
              kind="danger"
              title={t('Delete')}
              accessibilityLabel={t('Delete {name}', { name: tpl.name })}
              onPress={async () => {
                if (await confirm(t('Delete template?'), t('"{name}" will be deleted. Past workouts are kept.', { name: tpl.name || t('Untitled template') }))) deleteTemplate(tpl.id);
              }}
            />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
