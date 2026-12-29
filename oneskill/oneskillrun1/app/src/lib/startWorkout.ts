import { router } from 'expo-router';
import { showDialog } from '../components/Dialog';
import type { WorkoutTemplate } from '../core/types';
import { createEmptySession, createSessionFromTemplate } from '../core/workout';
import { t } from '../i18n';
import { setActive, useStore } from '../state/store';

/** Starts a workout from a template or empty (FR-7), guarding an unfinished one (FR-13). */
export async function startWorkout(template?: WorkoutTemplate) {
  const { active, sessions } = useStore.getState();
  if (active) {
    const choice = await showDialog(t('home.activeExistsTitle'), t('home.activeExistsMessage'), [
      { label: t('home.resume'), value: 'resume', variant: 'primary' },
      { label: t('home.discardAndStart'), value: 'discard', variant: 'danger' },
      { label: t('common.cancel'), value: 'cancel', variant: 'secondary' },
    ]);
    if (choice === 'resume') return router.push('/workout');
    if (choice !== 'discard') return;
  }
  setActive(template ? createSessionFromTemplate(template, sessions) : createEmptySession(t('home.emptyWorkoutName')));
  router.push('/workout');
}
