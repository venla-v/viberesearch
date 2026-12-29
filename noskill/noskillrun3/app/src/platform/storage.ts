// Native key-value storage backed by JSON files in the app's document
// directory. Writes go to a temporary file first and are then moved over the
// original, so a crash or power loss mid-write never corrupts saved data
// (NFR-13). The web implementation lives in storage.web.ts.

import { Directory, File, Paths } from 'expo-file-system';

const dir = new Directory(Paths.document, 'liftlog-data');

function ensureDir() {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

function fileFor(key: string): File {
  return new File(dir, `${key}.json`);
}

export async function getItem(key: string): Promise<string | null> {
  ensureDir();
  const f = fileFor(key);
  if (f.exists) return f.text();
  const tmp = new File(dir, `${key}.json.tmp`);
  if (tmp.exists) return tmp.text(); // crashed between write and move
  return null;
}

export async function setItem(key: string, value: string): Promise<void> {
  ensureDir();
  const tmp = new File(dir, `${key}.json.tmp`);
  if (tmp.exists) tmp.delete();
  tmp.create();
  await tmp.write(value);
  await tmp.move(fileFor(key), { overwrite: true });
}

export async function removeItem(key: string): Promise<void> {
  ensureDir();
  for (const f of [fileFor(key), new File(dir, `${key}.json.tmp`)]) if (f.exists) f.delete();
}

// Native file writes complete within milliseconds and the OS lets the app
// finish them when backgrounded, so no synchronous copy is needed.
export function setItemSync(_key: string, _value: string | null): void {}

export function getItemSync(_key: string): string | null {
  return null;
}
