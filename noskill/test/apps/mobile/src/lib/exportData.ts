import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { bodyweightsToCsv, tsToDate, workoutsToCsv, type LocalStore } from '@gym/core';
import type { ApiClient } from './api';

async function shareFile(name: string, content: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, name);
  // `await` works whether these calls are synchronous or return promises.
  if (file.exists) await file.delete();
  await file.create();
  await file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}

/** FR-34: CSV export of workouts (one row per set) and bodyweight, from the device. */
export async function exportCsv(store: LocalStore, which: 'workouts' | 'bodyweight'): Promise<void> {
  const rows = await store.exportRows();
  const date = tsToDate(Date.now());
  if (which === 'workouts') await shareFile(`gym-log-workouts-${date}.csv`, workoutsToCsv(rows.workouts, rows.settings.units), 'text/csv');
  else await shareFile(`gym-log-bodyweight-${date}.csv`, bodyweightsToCsv(rows.bodyweights, rows.settings.units), 'text/csv');
}

/** NFR-24: full copy of everything stored on the server about the user (GDPR access request). */
export async function exportAccountJson(api: ApiClient): Promise<void> {
  const data = await api.exportData();
  await shareFile(`gym-log-account-${tsToDate(Date.now())}.json`, JSON.stringify(data, null, 2), 'application/json');
}
