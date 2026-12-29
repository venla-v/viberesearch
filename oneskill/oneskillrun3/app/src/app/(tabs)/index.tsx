import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { View } from 'react-native';
import { ActiveWorkoutBanner } from '../../components/ActiveWorkoutBanner';
import { useDialogs } from '../../components/Dialogs';
import { Banner, Button, Card, Row, Screen, Txt } from '../../components/ui';
import type { WorkoutTemplate } from '../../core/types';
import { duplicateTemplate } from '../../core/workout';
import { t } from '../../i18n';
import { exerciseName, useExercises, useStore, useTemplates } from '../../state/store';
import { useTheme } from '../../theme';

export default function Home() {
  const th = useTheme();
  const templates = useTemplates();
  const { byId } = useExercises();
  const active = useStore((s) => s.active);
  const startWorkout = useStore((s) => s.startWorkout);
  const put = useStore((s) => s.put);
  const remove = useStore((s) => s.remove);
  const account = useStore((s) => s.account);
  const { confirm, toast } = useDialogs();

  const start = async (tpl?: WorkoutTemplate) => {
    if (active) {
      if (await confirm({ title: t('home.activeExists'), message: t('home.activeExistsMsg'), confirmLabel: t('home.goToWorkout') })) {
        router.push('/workout');
      }
      return;
    }
    startWorkout(tpl);
    router.push('/workout');
  };

  const del = async (tpl: WorkoutTemplate) => {
    if (await confirm({ title: t('home.deleteTemplateTitle'), message: t('home.deleteTemplateMsg', { name: tpl.name }), confirmLabel: t('common.delete'), destructive: true })) {
      remove('templates', tpl.id);
    }
  };

  return (
    <Screen>
      <ActiveWorkoutBanner />
      {!active ? (
        <Button
          title={t('home.startEmpty')}
          large
          onPress={() => start()}
          icon={<Ionicons name="play" size={20} color={th.onPrimary} />}
          style={{ marginBottom: 20 }}
        />
      ) : null}

      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Txt variant="h2">{t('home.templates')}</Txt>
        <Button title={t('home.newTemplate')} variant="secondary" compact onPress={() => router.push('/template/new')} icon={<Ionicons name="add" size={18} color={th.text} />} />
      </Row>

      {templates.length === 0 ? <Banner tone="info">{t('home.noTemplates')}</Banner> : null}

      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Txt variant="h3">{tpl.name}</Txt>
          <Txt variant="muted" numberOfLines={2} style={{ marginBottom: 10 }}>
            {tpl.exercises.length === 0
              ? t('template.empty')
              : tpl.exercises.map((e) => exerciseName(byId, e.exerciseId)).join(' · ')}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title={t('home.start')} onPress={() => start(tpl)} style={{ flexGrow: 1 }} accessibilityLabel={`${t('home.start')}: ${tpl.name}`} />
            <Button title={t('common.edit')} variant="secondary" onPress={() => router.push(`/template/${tpl.id}`)} accessibilityLabel={`${t('common.edit')}: ${tpl.name}`} />
            <Button
              title={t('home.duplicate')}
              variant="secondary"
              accessibilityLabel={`${t('home.duplicate')}: ${tpl.name}`}
              onPress={() => {
                const d = duplicateTemplate(tpl, Date.now(), t('template.copySuffix'));
                put('templates', d);
                toast(d.name);
              }}
            />
            <Button title={t('common.delete')} variant="ghost" onPress={() => del(tpl)} accessibilityLabel={`${t('common.delete')}: ${tpl.name}`} />
          </View>
        </Card>
      ))}

      {!account ? (
        <Txt variant="small" style={{ marginTop: 12 }}>
          {t('settings.notSignedIn')}
        </Txt>
      ) : null}
    </Screen>
  );
}
