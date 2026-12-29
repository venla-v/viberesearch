import { router } from 'expo-router';
import { useNow } from '../../hooks/useNow';
import { useDialog } from '../../components/Dialog';
import { Banner, Button, Card, EmptyState, ListItem, Screen, T } from '../../components/ui';
import { sortedHistory } from '../../core/history';
import { sortedTemplates } from '../../core/templates';
import { workoutDurationMs } from '../../core/workout';
import { formatDate, formatRelative, t } from '../../i18n';
import { discardActive, startWorkout } from '../../store/actions';
import { useAppState } from '../../store/store';

export default function Home() {
  const active = useAppState((d) => d.active);
  const templates = useAppState((d) => d.templates);
  const workouts = useAppState((d) => d.workouts);
  const account = useAppState((d) => d.account);
  const dialog = useDialog();
  const now = useNow(30000);
  const last = sortedHistory(workouts)[0];

  async function start(templateId: string | null) {
    if (active) {
      const choice = await dialog.choose({
        title: t('home.alreadyActiveTitle'),
        message: t('home.alreadyActiveMessage'),
        cancelValue: 'cancel' as const,
        buttons: [
          { label: t('home.resume'), value: 'resume' as const },
          { label: t('home.discardAndStart'), value: 'discard' as const, variant: 'danger' },
          { label: t('common.cancel'), value: 'cancel' as const, variant: 'secondary' },
        ],
      });
      if (choice === 'cancel') return;
      if (choice === 'discard') {
        const ok = await dialog.confirm({
          title: t('workout.discardTitle'),
          message: t('workout.discardMessage'),
          confirmLabel: t('common.delete'),
          destructive: true,
        });
        if (!ok) return;
        discardActive();
      }
      if (choice === 'resume') {
        router.push('/workout');
        return;
      }
    }
    startWorkout(templateId);
    router.push('/workout');
  }

  return (
    <Screen>
      {active ? (
        <Card>
          <T variant="heading">{t('home.inProgress')}</T>
          <T>
            {t('home.inProgressDetail', { name: active.name, time: formatRelative(workoutDurationMs(active, now)) })}
          </T>
          <Button
            label={t('home.resume')}
            icon="play"
            variant="success"
            onPress={() => router.push('/workout')}
            testID="resume-workout"
          />
        </Card>
      ) : null}

      <T variant="title">{t('home.title')}</T>
      <Button label={t('home.startEmpty')} icon="plus" onPress={() => start(null)} testID="start-empty" />

      <T variant="heading">{t('home.fromTemplate')}</T>
      {Object.keys(templates).length === 0 ? (
        <EmptyState
          text={t('home.noTemplates')}
          action={
            <Button label={t('home.createTemplate')} variant="secondary" onPress={() => router.push('/templates')} />
          }
        />
      ) : (
        sortedTemplates(templates).map((tpl) => (
          <ListItem
            key={tpl.id}
            title={tpl.name}
            subtitle={t('home.exercisesCount', { count: tpl.exercises.length })}
            onPress={() => start(tpl.id)}
            accessibilityLabel={`${t('templates.start')}: ${tpl.name}`}
          />
        ))
      )}

      {last ? (
        <T variant="small">{t('home.lastWorkout', { name: last.name, date: formatDate(last.startedAt) })}</T>
      ) : null}
      {!account ? <Banner text={t('home.offlineNote')} /> : null}
    </Screen>
  );
}
