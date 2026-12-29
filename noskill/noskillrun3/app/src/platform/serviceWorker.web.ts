// Registers the offline service worker for production web builds so the app
// shell loads without a network. Skipped in development (Metro dev server).
export function registerServiceWorker(): void {
  if (__DEV__) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () =>
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker registration failed', e));
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', () => void register(), { once: true });
}
