import { router } from 'expo-router';
import { useMemo } from 'react';

import { t } from '@/i18n';
import { deleteTemplate, duplicateTemplate, newTemplate } from '@/store/actions';
import { exerciseById, live, useStore } from '@/store/store';
import { Button, Card, Row, Screen, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { startWorkoutAndOpen } from '@/ui/hooks';

export default function Templates() {
  const map = useStore((s) => s.templates);
  const templates = useMemo(() => live(map).sort((a, b) => a.name.localeCompare(b.name)), [map]);

  const edit = (id: string) => router.push({ pathname: '/template/[id]', params: { id } });

  return (
    <Screen>
      <Button v="primary" icon="add" label={t('templates.new')} onPress={() => edit(newTemplate().id)} testID="new-template" />
      {templates.length === 0 && <T v="muted">{t('templates.empty')}</T>}
      {templates.map((tp) => {
        const name = tp.name || t('templates.untitled');
        return (
          <Card key={tp.id}>
            <T v="h2">{name}</T>
            <T v="muted">{tp.exercises.map((e) => exerciseById(e.exerciseId)?.name ?? '?').join(', ') || t('templates.noExercises')}</T>
            <Row>
              <Button v="primary" icon="play" label={t('home.start')} a11yLabel={`${t('home.start')} ${name}`} onPress={() => startWorkoutAndOpen(tp.id)} />
              <Button icon="create-outline" label={t('common.edit')} a11yLabel={`${t('common.edit')} ${name}`} onPress={() => edit(tp.id)} />
              <Button icon="copy-outline" label={t('templates.duplicate')} a11yLabel={`${t('templates.duplicate')} ${name}`} onPress={() => duplicateTemplate(tp.id, t('templates.copySuffix'))} />
              <Button v="danger" icon="trash-outline" label={t('common.delete')} a11yLabel={`${t('common.delete')} ${name}`}
                onPress={async () => { if (await confirm(t('templates.deleteConfirm', { name }))) deleteTemplate(tp.id); }} />
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
