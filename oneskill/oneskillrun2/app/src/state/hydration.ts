import { useSyncExternalStore } from 'react';
import { useDataStore } from './dataStore';
import { useWorkoutStore } from './workoutStore';

/** True once both persisted stores have loaded from device storage. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, check, check);
}

function check(): boolean {
  return useDataStore.persist.hasHydrated() && useWorkoutStore.persist.hasHydrated();
}

function subscribe(onChange: () => void): () => void {
  const u1 = useDataStore.persist.onFinishHydration(onChange);
  const u2 = useWorkoutStore.persist.onFinishHydration(onChange);
  return () => {
    u1();
    u2();
  };
}
