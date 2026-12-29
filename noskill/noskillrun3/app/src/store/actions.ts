// User-facing actions. Each one applies a pure core function and stores the
// result; persistence and sync follow automatically (see store.ts, sync.ts).

import {
  commitActiveWorkout,
  deleteBodyweight,
  deleteTemplate as deleteTemplateData,
  deleteWorkout as deleteWorkoutData,
  hasPendingChanges,
  markAllPending,
  putBodyweight,
  putExercise,
  putSettings,
  putTemplate,
  putWorkout,
  signedOutData,
} from '../core/data';
import { newId } from '../core/ids';
import { createTemplate, duplicateTemplate as duplicateTemplateCore } from '../core/templates';
import type {
  Account,
  BodyweightEntry,
  Equipment,
  Exercise,
  MuscleGroup,
  Settings,
  Template,
  Workout,
} from '../core/types';
import {
  finishWorkout as finishWorkoutCore,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  templateFromWorkout,
  type IncompleteSetPolicy,
} from '../core/workout';
import { api, type SessionResponse } from '../api/client';
import { t } from '../i18n';
import { flushWrites, getState, update } from './store';
import { syncNow } from './sync';

const now = () => Date.now();

// --- workouts ---------------------------------------------------------------

export function startWorkout(templateId: string | null): Workout {
  const d = getState();
  const tpl = templateId ? d.templates[templateId] : undefined;
  const w = tpl ? startWorkoutFromTemplate(tpl, d.workouts, now()) : startEmptyWorkout(now(), t('workout.title'));
  update((cur) => ({ ...cur, active: w }));
  return w;
}

/** Applies a change to the in-progress workout. Saved immediately (FR-13, NFR-13). */
export function updateActive(fn: (w: Workout, at: number) => Workout): void {
  update((cur) => (cur.active ? { ...cur, active: fn(cur.active, now()) } : cur));
}

export function discardActive(): void {
  update((cur) => ({ ...cur, active: null }));
}

export function finishActive(policy: IncompleteSetPolicy): Workout | null {
  const active = getState().active;
  if (!active) return null;
  const finished = finishWorkoutCore(active, now(), policy);
  update((cur) => commitActiveWorkout(cur, finished));
  return finished;
}

/** Edits a finished workout in history (FR-21). */
export function updatePastWorkout(id: string, fn: (w: Workout, at: number) => Workout): void {
  update((cur) => {
    const w = cur.workouts[id];
    return w ? putWorkout(cur, { ...fn(w, now()), updatedAt: now() }) : cur;
  });
}

export function deleteWorkout(id: string): void {
  update((cur) => deleteWorkoutData(cur, id, now()));
}

export function saveWorkoutAsTemplate(w: Workout, name: string): Template {
  const tpl = templateFromWorkout(w, name, now());
  update((cur) => putTemplate(cur, tpl));
  return tpl;
}

// --- templates --------------------------------------------------------------

export function newTemplate(name: string): Template {
  const tpl = createTemplate(name || t('templates.defaultName'), now());
  update((cur) => putTemplate(cur, tpl));
  return tpl;
}

export function updateTemplate(id: string, fn: (tpl: Template, at: number) => Template): void {
  update((cur) => {
    const tpl = cur.templates[id];
    return tpl ? putTemplate(cur, fn(tpl, now())) : cur;
  });
}

export function duplicateTemplate(id: string): Template | null {
  const tpl = getState().templates[id];
  if (!tpl) return null;
  const copy = duplicateTemplateCore(tpl, now(), t('templates.copySuffix'));
  update((cur) => putTemplate(cur, copy));
  return copy;
}

export function deleteTemplate(id: string): void {
  update((cur) => deleteTemplateData(cur, id, now()));
}

// --- exercises --------------------------------------------------------------

export function addCustomExercise(name: string, muscleGroup: MuscleGroup, equipment: Equipment): Exercise {
  const ex: Exercise = { id: newId(), name: name.trim(), muscleGroup, equipment, builtIn: false, updatedAt: now() };
  update((cur) => putExercise(cur, ex));
  return ex;
}

export function archiveCustomExercise(id: string): void {
  update((cur) => {
    const ex = cur.exercises[id];
    return ex ? putExercise(cur, { ...ex, archived: true, updatedAt: now() }) : cur;
  });
}

// --- bodyweight & settings ----------------------------------------------------

export function logBodyweight(date: string, weightKg: number): void {
  const existing = Object.values(getState().bodyweight).find((b) => b.date === date);
  const entry: BodyweightEntry = { id: existing?.id ?? newId(), date, weight: weightKg, updatedAt: now() };
  update((cur) => putBodyweight(cur, entry));
}

export function removeBodyweight(id: string): void {
  update((cur) => deleteBodyweight(cur, id, now()));
}

export function updateSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): void {
  update((cur) => putSettings(cur, { ...cur.settings, ...patch, updatedAt: now() }));
}

// --- account ----------------------------------------------------------------

/**
 * Completes sign-in. Data from a no-account session is merged into the
 * account; data belonging to a different account is removed first.
 */
export async function completeSignIn(res: SessionResponse): Promise<void> {
  const account: Account = { userId: res.user.id, email: res.user.email, token: res.token };
  update((cur) => {
    const previous = cur.account;
    if (previous && previous.userId !== account.userId) {
      return { ...signedOutData(cur), account };
    }
    if (previous && previous.userId === account.userId) {
      return { ...cur, account, sync: { ...cur.sync, lastError: null } };
    }
    const merged = markAllPending(cur);
    return { ...merged, account, sync: { ...merged.sync, cursor: 0, lastError: null } };
  });
  await syncNow();
}

export function hasUnsyncedChanges(): boolean {
  return hasPendingChanges(getState());
}

export async function signOut(): Promise<void> {
  const token = getState().account?.token;
  if (token) {
    try {
      await api.logout(token);
    } catch {
      /* offline: the session expires on its own */
    }
  }
  update((cur) => ({ ...signedOutData(cur), active: cur.active }));
  await flushWrites();
}

export async function deleteAccount(): Promise<void> {
  const token = getState().account?.token;
  if (!token) throw new Error('not signed in');
  await api.deleteAccount(token);
  update((cur) => signedOutData(cur));
  await flushWrites();
}

export async function deleteLocalData(): Promise<void> {
  update((cur) => ({ ...signedOutData(cur), account: null }));
  await flushWrites();
}
