import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { confirm } from '../../components/Dialog';
import { Body, Button, Card, H2, IconButton, Muted, Row, Screen } from '../../components/ui';
import { duplicateTemplate, liveTemplates } from '../../core/templates';
import { t } from '../../i18n';
import { useExerciseName } from '../../lib/hooks';
import { beginWorkout } from '../../lib/startWorkout';
import { useData } from '../../store/data';
import { useTheme } from '../../theme';

export default function Templates() {
  const router = useRouter();
  const th = useTheme();
  const map = useData((s) => s.templates);
  const templates = useMemo(() => liveTemplates(map), [map]);
  const name = useExerciseName();

  return (
    <Screen>
      <Button icon="add" title={t('templates.new')} onPress={() => router.push({ pathname: '/template/[id]', params: { id: 'new' } })} testID="new-template" />
      {templates.length === 0 ? <Muted>{t('templates.empty')}</Muted> : null}
      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2 style={{ flex: 1 }}>{tpl.name}</H2>
            <IconButton icon="create-outline" label={`${t('common.edit')} ${tpl.name}`} onPress={() => router.push({ pathname: '/template/[id]', params: { id: tpl.id } })} />
            <IconButton
              icon="copy-outline"
              label={`${t('common.duplicate')} ${tpl.name}`}
              onPress={() => useData.getState().saveTemplate(duplicateTemplate(tpl, Date.now(), t('templates.copySuffix')))}
            />
            <IconButton
              icon="trash-outline"
              color={th.danger}
              label={`${t('common.delete')} ${tpl.name}`}
              onPress={async () => {
                if (await confirm(t('templates.deleteConfirmTitle'), t('templates.deleteConfirm', { name: tpl.name }), t('common.delete')))
                  useData.getState().deleteTemplate(tpl.id);
              }}
            />
          </Row>
          <View style={{ gap: 2 }}>
            {tpl.exercises.length === 0 ? <Muted>{t('templates.noExercises')}</Muted> : null}
            {tpl.exercises.map((e) => (
              <Body key={e.id}>
                {name(e.exerciseId)}
                {e.plannedSets ? ` · ${e.plannedSets} × ${e.targetReps ?? '–'}` : ''}
              </Body>
            ))}
          </View>
          <Button icon="play" title={t('templates.startWorkout')} onPress={() => beginWorkout(router, tpl.id)} accessibilityLabel={`${t('templates.startWorkout')}: ${tpl.name}`} />
        </Card>
      ))}
    </Screen>
  );
}
