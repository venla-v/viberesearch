import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useApp } from './store';

/**
 * Background sync (NFR-12): every minute, shortly after local changes, when the app comes
 * back to the foreground, and when the browser goes back online. Does nothing without an account.
 */
export function useAutoSync() {
  const signedIn = useApp((s) => !!s.account && !s.account.expired);
  useEffect(() => {
    if (!signedIn) return;
    const sync = () => useApp.getState().syncNow();
    sync();
    const interval = setInterval(sync, 60_000);
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const unsub = useApp.subscribe((s, prev) => {
      if (s.data.meta !== prev.data.meta) {
        clearTimeout(debounce);
        debounce = setTimeout(sync, 2_000);
      }
    });
    const appState = AppState.addEventListener('change', (st) => st === 'active' && sync());
    const online = () => sync();
    if (Platform.OS === 'web') window.addEventListener('online', online);
    return () => {
      clearInterval(interval);
      clearTimeout(debounce);
      unsub();
      appState.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', online);
    };
  }, [signedIn]);
}
