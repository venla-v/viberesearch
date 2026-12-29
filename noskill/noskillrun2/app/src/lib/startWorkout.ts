import type { useRouter } from 'expo-router';
import { notify } from '../components/Dialog';
import { startWorkout } from '../core/workout';
import { t } from '../i18n';
import { useData } from '../store/data';
import { useWorkout } from '../store/workout';

export async function beginWorkout(router: ReturnType<typeof useRouter>, templateId?: string) {
  if (useWorkout.getState().active) {
    await notify(t('home.resumeTitle'), t('home.alreadyActive'));
    router.push('/workout');
    return;
  }
  const { sessions, templates } = useData.getState();
  const template = templateId ? templates[templateId] : undefined;
  useWorkout.getState().start(startWorkout({ sessions, now: Date.now(), name: t('home.defaultName'), template: template && !template.deleted ? template : undefined }));
  router.push('/workout');
}
