import { useCallback, useEffect, useState } from 'react';
import { findExercise } from '../core/exercises';
import { t } from '../i18n';
import { useData } from '../store/data';

export function useExerciseName() {
  const custom = useData((s) => s.exercises);
  return useCallback((id: string) => findExercise(id, custom)?.name ?? t('common.unknownExercise'), [custom]);
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useUnit() {
  return useData((s) => s.settings.unit);
}
