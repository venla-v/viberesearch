import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Goes back, or to a fallback screen when the page was opened directly (e.g. by URL on the web). */
export function goBack(router: Router, fallback: '/' | '/settings' | '/templates' | '/history' = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
