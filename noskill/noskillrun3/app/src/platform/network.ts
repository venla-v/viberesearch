// Connectivity hints used to trigger sync. On native we simply retry on an
// interval and when the app returns to the foreground.
import { AppState } from 'react-native';

export function onReconnect(cb: () => void): () => void {
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') cb();
  });
  return () => sub.remove();
}
