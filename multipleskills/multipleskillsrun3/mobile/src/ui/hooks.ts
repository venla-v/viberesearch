import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import { beginWorkout } from '@/store/actions';
import { getState } from '@/store/store';
import { notify } from './confirm';

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

/** Starts (or resumes, if one is running) a workout and opens it. */
export function startWorkoutAndOpen(templateId?: string) {
  if (getState().active && templateId) notify(t('workout.alreadyActive'));
  beginWorkout(templateId);
  router.push('/workout');
}
