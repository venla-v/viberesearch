// Sync again when the browser comes back online or the tab becomes visible.
export function onReconnect(cb: () => void): () => void {
  const onVis = () => {
    if (document.visibilityState === 'visible') cb();
  };
  window.addEventListener('online', cb);
  document.addEventListener('visibilitychange', onVis);
  return () => {
    window.removeEventListener('online', cb);
    document.removeEventListener('visibilitychange', onVis);
  };
}
