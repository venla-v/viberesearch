import { NetworkError } from '@/sync/api';
import { s } from '@/i18n';

export function errorMessage(e: unknown): string {
  if (e instanceof NetworkError) return s.auth.serverUnreachable;
  return (e as Error)?.message ?? s.common.error;
}
