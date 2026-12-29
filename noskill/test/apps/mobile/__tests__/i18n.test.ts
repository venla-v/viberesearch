import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import i18n from '../src/i18n';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('translations (NFR-7)', () => {
  it('every literal key used in the app exists in English', () => {
    const missing: string[] = [];
    for (const file of files(join(__dirname, '../src'))) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) {
        const key = m[1]!;
        if (!i18n.exists(key) && !i18n.exists(`${key}_one`)) missing.push(`${key} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('has labels for every muscle group, equipment type and time range', () => {
    const { MUSCLE_GROUPS, EQUIPMENT, TIME_RANGES } = require('@gym/core');
    for (const g of MUSCLE_GROUPS) expect(i18n.exists(`muscle.${g}`)).toBe(true);
    for (const e of EQUIPMENT) expect(i18n.exists(`equipment.${e}`)).toBe(true);
    for (const r of TIME_RANGES) expect(i18n.exists(`range.${r}`)).toBe(true);
    for (const s of ['idle', 'syncing', 'offline', 'error', 'signedOut']) expect(i18n.exists(`sync.${s}`)).toBe(true);
    for (const s of ['what', 'why', 'where', 'rights', 'crash', 'contact']) expect(i18n.exists(`privacy.${s}Title`)).toBe(true);
  });
});
