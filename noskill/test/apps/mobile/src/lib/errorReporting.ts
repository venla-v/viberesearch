import * as Sentry from '@sentry/react-native';
import { appConfig } from './config';

let enabled = false;

/**
 * Crash reporting (NFR-35) only runs when a DSN is configured AND the user opted in (NFR-26).
 * No personal data is attached: no IP/user info, no screenshots, no breadcrumbs with payloads.
 */
export async function initCrashReporting(consent: boolean): Promise<void> {
  if (!appConfig.sentryDsn || !consent || enabled) return;
  Sentry.init({
    dsn: appConfig.sentryDsn,
    environment: appConfig.variant,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    beforeBreadcrumb: (b) => (b.category === 'console' || b.category === 'fetch' || b.category === 'xhr' ? null : b),
    beforeSend: (event) => {
      delete event.user;
      delete event.request;
      return event;
    },
  });
  enabled = true;
}

export async function disableCrashReporting(): Promise<void> {
  if (!enabled) return;
  await Sentry.close();
  enabled = false;
}

export function reportError(error: unknown): void {
  if (__DEV__) console.warn(error);
  if (enabled) Sentry.captureException(error);
}

export const crashReportingAvailable = () => Boolean(appConfig.sentryDsn);
