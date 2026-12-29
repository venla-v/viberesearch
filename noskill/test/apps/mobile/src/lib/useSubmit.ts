import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from './api';
import { reportError } from './errorReporting';

/** Runs a form action, tracking loading state and turning API errors into readable messages. */
export function useSubmit() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(fn: () => Promise<void>) {
    setLoading(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof ApiError)) reportError(e);
      setError(e instanceof ApiError ? t(`errors.${e.code}`, { defaultValue: t('errors.generic') }) : t('errors.generic'));
    } finally {
      setLoading(false);
    }
  }
  return { loading, error, setError, submit };
}
