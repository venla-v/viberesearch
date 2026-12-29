import { describe, expect, it } from 'vitest';
import { bodyweightCsv, csvField, fullJsonExport, workoutsCsv } from '../csv';
import { emptyData } from '../types';
import { NOW, session, set } from './fixtures';

describe('csv export (FR-34)', () => {
  it('escapes fields and neutralises formulas', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(undefined)).toBe('');
    expect(csvField(-5)).toBe('-5');
  });

  it('exports one row per set in the chosen unit', () => {
    const d = emptyData();
    d.sessions.s = session('s', NOW, [{ exerciseId: 'builtin-bench-press', sets: [set(5, 100), set(5, 100)] }], {
      name: 'Push, heavy',
    });
    const lines = workoutsCsv(d, 'lb').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('weight_lb');
    expect(lines[1]).toContain('"Push, heavy"');
    expect(lines[1]).toContain('Bench Press');
    expect(lines[1]).toContain('220.5');
  });

  it('exports bodyweight and full JSON', () => {
    const d = emptyData();
    d.bodyweights.b = { id: 'b', date: '2026-01-02', weightKg: 80, createdAt: 1, updatedAt: 1 };
    expect(bodyweightCsv(d, 'kg')).toBe('date,weight_kg\r\n2026-01-02,80\r\n');
    const json = JSON.parse(fullJsonExport(d, NOW));
    expect(json.bodyweight).toHaveLength(1);
    expect(json.format).toBe('gymlog-export');
  });
});
