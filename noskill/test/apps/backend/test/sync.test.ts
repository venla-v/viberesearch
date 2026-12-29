import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exerciseProgress, predictExercise, exerciseSessions, workoutCounts, volumeSeries } from '@gym/core';
import { testApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => {
  t = await testApp();
});
afterAll(() => t.close());

const DAY = 86400_000;

describe('acceptance: offline workout, then sync to another device (section 7, items 2 and 3)', () => {
  it('a template and an offline workout show up in history and statistics on a second device', async () => {
    let token = '';
    let clock = Date.now() - 30 * DAY;
    const phoneA = await t.device(() => token, () => clock);

    // Offline, without an account (FR-31): create a template and complete a workout.
    const tpl = await phoneA.store.createTemplate('Full body', ['bi-squat', 'bi-bench-press']);
    const w1 = await phoneA.store.startWorkout({ templateId: tpl, name: 'Workout' });
    let d = (await phoneA.store.getWorkoutDetail(w1))!;
    for (const e of d.exercises) {
      for (const s of e.sets) await phoneA.store.updateSet(s.id, { reps: 5, weightKg: e.exerciseId === 'bi-squat' ? 100 : 70, completed: true });
    }
    clock += 3600_000;
    await phoneA.store.finishWorkout(w1);
    await phoneA.store.logBodyweight('2026-01-01', 80);
    await phoneA.store.updateSettings({ units: 'lb' });
    expect(await phoneA.store.countDirty()).toBeGreaterThan(5);

    // Create an account, then sync.
    const u = await t.register();
    token = u.accessToken;
    const r1 = await phoneA.sync.sync();
    expect(r1.pushed).toBeGreaterThan(5);
    expect(await phoneA.store.countDirty()).toBe(0);

    // Second device signs in and syncs.
    const phoneB = await t.device(() => token, () => clock);
    const r2 = await phoneB.sync.sync();
    expect(r2.pulled).toBe(r1.pushed);
    expect((await phoneB.store.listTemplates()).map((x) => x.name)).toEqual(['Full body']);
    expect((await phoneB.store.getTemplate(tpl))!.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat', 'bi-bench-press']);
    const history = await phoneB.store.listWorkouts();
    expect(history.map((h) => h.id)).toEqual([w1]);
    expect(history[0]!.setCount).toBe(6);
    expect((await phoneB.store.getSettings()).units).toBe('lb');
    expect(await phoneB.store.listBodyweights()).toHaveLength(1);
    const workouts = await phoneB.store.loadFinishedWorkouts();
    expect(workoutCounts(workouts, 'all', clock).total).toBe(1);
    expect(volumeSeries(workouts, 'all', clock).totalReps).toBe(30);
    expect(exerciseProgress(workouts, 'bi-squat', 'all', clock).topSet.map((p) => p.value)).toEqual([100]);

    // Repeating the exercise on device B shows and pre-fills last time's results (item 3).
    clock += 2 * DAY;
    const w2 = await phoneB.store.startWorkout({ templateId: tpl, name: 'Workout' });
    const prev = await phoneB.store.getPreviousPerformance('bi-squat', w2);
    expect(prev?.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [5, 100],
      [5, 100],
      [5, 100],
    ]);
    d = (await phoneB.store.getWorkoutDetail(w2))!;
    expect(d.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([100, 100, 100]);

    // Several more sessions, synced back to A: prediction becomes available.
    for (let i = 0; i < 4; i++) {
      if (i > 0) {
        clock += 7 * DAY;
        await phoneB.store.startWorkout({ templateId: tpl, name: 'Workout' });
      }
      const active = (await phoneB.store.getActiveWorkout())!;
      const det = (await phoneB.store.getWorkoutDetail(active.id))!;
      for (const s of det.exercises[0]!.sets) await phoneB.store.updateSet(s.id, { weightKg: 102.5 + i * 2.5, completed: true });
      await phoneB.store.finishWorkout(active.id, 'remove');
    }
    await phoneB.sync.sync();
    await phoneA.sync.sync();
    const sessions = exerciseSessions(await phoneA.store.loadFinishedWorkouts(), 'bi-squat');
    expect(sessions.map((s) => s.topSetKg)).toEqual([100, 102.5, 105, 107.5, 110]);
    const prediction = predictExercise(sessions, clock);
    expect(prediction.topSet).not.toBeNull();
    expect(prediction.topSet!.changePerWeekKg).toBeGreaterThan(0);
  });
});

describe('conflicts (NFR-14)', () => {
  it('resolves concurrent edits by newest write and archives the losing version', async () => {
    const u = await t.register();
    let clock = 1_000_000;
    const a = await t.device(() => u.accessToken, () => clock);
    const b = await t.device(() => u.accessToken, () => clock);
    const tpl = await a.store.createTemplate('Original');
    await a.sync.sync();
    await b.sync.sync();

    // Both rename while offline; B's edit is newer.
    clock += 1000;
    await a.store.renameTemplate(tpl, 'Renamed on A');
    clock += 1000;
    await b.store.renameTemplate(tpl, 'Renamed on B');
    await b.sync.sync();
    const res = await a.sync.sync();
    expect(res.conflicts).toBe(1);
    expect((await a.store.getTemplate(tpl))!.name).toBe('Renamed on B');
    await b.sync.sync();
    expect((await b.store.getTemplate(tpl))!.name).toBe('Renamed on B');

    // The losing version isn't lost: it's in the export.
    const exp = (await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: { authorization: `Bearer ${u.accessToken}` } })).json();
    expect(exp.conflicts.map((c: { data: { name: string } }) => c.data.name)).toContain('Renamed on A');

    // Edits to different records on two devices merge without conflict.
    clock += 1000;
    const w = await a.store.startWorkout({ name: 'Empty' });
    await a.store.addWorkoutExercise(w, 'bi-squat');
    await a.sync.sync();
    await b.sync.sync();
    const set = (await b.store.getWorkoutDetail(w))!.exercises[0]!.sets[0]!;
    clock += 1000;
    await b.store.updateSet(set.id, { reps: 8, weightKg: 60 });
    await a.store.addSet((await a.store.getWorkoutDetail(w))!.exercises[0]!.id);
    await b.sync.sync();
    expect((await a.sync.sync()).conflicts).toBe(0);
    const merged = (await a.store.getWorkoutDetail(w))!.exercises[0]!.sets;
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ reps: 8, weightKg: 60 });
  });

  it('propagates deletions', async () => {
    const u = await t.register();
    const a = await t.device(() => u.accessToken);
    const b = await t.device(() => u.accessToken);
    const tpl = await a.store.createTemplate('To delete', ['bi-squat']);
    await a.sync.sync();
    await b.sync.sync();
    expect(await b.store.getTemplate(tpl)).not.toBeNull();
    await a.store.deleteTemplate(tpl);
    await a.sync.sync();
    await b.sync.sync();
    expect(await b.store.getTemplate(tpl)).toBeNull();
  });

  it('keeps edits made while a sync is in flight', async () => {
    const u = await t.register();
    const a = await t.device(() => u.accessToken);
    await a.store.createTemplate('First');
    const p = a.sync.sync();
    const second = await a.store.createTemplate('Second'); // written during the sync
    await p;
    await a.sync.sync();
    const b = await t.device(() => u.accessToken);
    await b.sync.sync();
    expect((await b.store.listTemplates()).map((x) => x.name).sort()).toEqual(['First', 'Second']);
    expect(await b.store.getTemplate(second)).not.toBeNull();
  });
});

describe('server validation, isolation and encryption (NFR-18, NFR-21)', () => {
  it('rejects invalid records and keeps users apart', async () => {
    const alice = await t.register();
    const bob = await t.register();
    const push = (token: string, changes: unknown[]) =>
      t.app.inject({ method: 'POST', url: '/v1/sync', headers: { authorization: `Bearer ${token}` }, payload: { deviceId: 'd1', cursor: 0, changes } });

    const bad = await push(alice.accessToken, [
      { type: 'set', id: 's1', updatedAt: 1, deleted: false, baseVersion: 0, data: { workoutExerciseId: 'we', position: 0, reps: -5, weightKg: 10, completed: true } },
      { type: 'template', id: 't-secret', updatedAt: 1, deleted: false, baseVersion: 0, data: { name: 'Alice secret plan' } },
    ]);
    const body = bad.json();
    expect(body.invalid).toHaveLength(1);
    expect(body.accepted).toHaveLength(1);
    expect((await push(alice.accessToken, [{ type: 'nope', id: 'x', updatedAt: 1, deleted: false, baseVersion: 0, data: {} }])).statusCode).toBe(400);

    // Bob writing a record with the same id doesn't touch Alice's, and Bob never sees Alice's data.
    const bobRes = (await push(bob.accessToken, [{ type: 'template', id: 't-secret', updatedAt: 2, deleted: false, baseVersion: 0, data: { name: 'Bob' } }])).json();
    expect(bobRes.rejected).toHaveLength(0);
    expect(JSON.stringify(bobRes.changes)).not.toContain('Alice');
    const aliceRes = (await push(alice.accessToken, [])).json();
    expect(aliceRes.changes.map((c: { data: { name: string } }) => c.data.name)).toEqual(['Alice secret plan']);

    // Encrypted at rest: the plaintext isn't in the database.
    const raw = await t.db.query<{ data: Uint8Array }>("SELECT data FROM records WHERE id = 't-secret'");
    for (const r of raw) expect(Buffer.from(r.data).toString('utf8')).not.toContain('secret');
  });

  it('asks the client to re-push after the server is restored from an older backup (NFR-15)', async () => {
    const u = await t.register();
    const a = await t.device(() => u.accessToken);
    const tpl = await a.store.createTemplate('Survives restore');
    await a.sync.sync();
    // Simulate a restore that lost this user's records.
    await t.db.query('DELETE FROM records WHERE user_id = $1', [u.user.id]);
    await t.db.query('UPDATE users SET sync_version = 0 WHERE id = $1', [u.user.id]);
    await a.sync.sync();
    const b = await t.device(() => u.accessToken);
    await b.sync.sync();
    expect(await b.store.getTemplate(tpl)).not.toBeNull();
  });
});

describe('GDPR export and account deletion (FR-35, NFR-24, TR-9, acceptance item 6)', () => {
  it('exports everything and deletes every trace of the user', async () => {
    const u = await t.register();
    const other = await t.register();
    const a = await t.device(() => u.accessToken);
    await a.store.createTemplate('Mine', ['bi-squat']);
    await a.store.logBodyweight('2026-03-01', 75);
    await a.sync.sync();
    const o = await t.device(() => other.accessToken);
    await o.store.createTemplate('Theirs');
    await o.sync.sync();

    const exp = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: { authorization: `Bearer ${u.accessToken}` } });
    expect(exp.statusCode).toBe(200);
    const data = exp.json();
    expect(data.user.email).toBe(u.email);
    expect(data.records.template[0].name).toBe('Mine');
    expect(data.records.bodyweight[0]).toMatchObject({ date: '2026-03-01', weightKg: 75 });
    expect(JSON.stringify(data)).not.toContain('Theirs');
    expect(JSON.stringify(data)).not.toContain('password_hash');

    const wrong = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: { authorization: `Bearer ${u.accessToken}` }, payload: { password: 'nope' } });
    expect(wrong.statusCode).toBe(401);
    const del = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: { authorization: `Bearer ${u.accessToken}` }, payload: { password: u.password } });
    expect(del.statusCode).toBe(204);

    for (const table of ['users', 'sessions', 'records', 'sync_conflicts', 'password_resets']) {
      const col = table === 'users' ? 'id' : 'user_id';
      const rows = await t.db.query(`SELECT 1 FROM ${table} WHERE ${col} = $1`, [u.user.id]);
      expect(rows, table).toHaveLength(0);
    }
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${u.accessToken}` } })).statusCode).toBe(401);
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: u.email, password: u.password } });
    expect(login.statusCode).toBe(401);
    // The other user's data is untouched.
    expect((await t.db.query('SELECT 1 FROM records WHERE user_id = $1', [other.user.id])).length).toBe(1);
  });
});

describe('health', () => {
  it('reports ok', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ ok: true });
  });
});
