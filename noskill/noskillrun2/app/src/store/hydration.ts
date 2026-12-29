import { useEffect, useState } from 'react';
import { useData } from './data';
import { useWorkout } from './workout';

export function useHydrated(): boolean {
  const [ready, setReady] = useState(() => useData.persist.hasHydrated() && useWorkout.persist.hasHydrated());
  useEffect(() => {
    const check = () => setReady(useData.persist.hasHydrated() && useWorkout.persist.hasHydrated());
    const u1 = useData.persist.onFinishHydration(check);
    const u2 = useWorkout.persist.onFinishHydration(check);
    check();
    return () => {
      u1();
      u2();
    };
  }, []);
  return ready;
}
