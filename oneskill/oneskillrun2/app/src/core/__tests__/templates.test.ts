import { beforeEach, describe, expect, it } from 'vitest';
import {
  addTemplateExercise,
  createTemplate,
  duplicateTemplate,
  moveTemplateExercise,
  removeTemplateExercise,
  templateFromSession,
  updateTemplateExercise,
} from '../templates';
import { NOW, session, set, useDeterministicIds } from './fixtures';

beforeEach(useDeterministicIds);

describe('templates', () => {
  it('creates, edits, reorders, removes exercises (FR-3, FR-4, FR-5)', () => {
    let t = createTemplate('  Legs ', NOW);
    expect(t.name).toBe('Legs');
    t = addTemplateExercise(t, 'squat', NOW);
    t = addTemplateExercise(t, 'leg-curl', NOW);
    t = addTemplateExercise(t, 'calf', NOW);
    const [a, b, c] = t.exercises.map((e) => e.id);
    t = moveTemplateExercise(t, c, -2, NOW);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['calf', 'squat', 'leg-curl']);
    t = removeTemplateExercise(t, b, NOW);
    t = updateTemplateExercise(t, a, { plannedSets: 5, targetReps: 5, targetWeightKg: 100 }, NOW + 1);
    expect(t.exercises).toHaveLength(2);
    expect(t.exercises.find((e) => e.id === a)).toMatchObject({ plannedSets: 5, targetReps: 5, targetWeightKg: 100 });
    expect(t.updatedAt).toBe(NOW + 1);
  });

  it('names an unnamed template', () => {
    expect(createTemplate('   ', NOW).name).toBe('New template');
  });

  it('duplicates with new ids (FR-6)', () => {
    let t = addTemplateExercise(createTemplate('Push', NOW), 'bench', NOW);
    const d = duplicateTemplate(t, NOW + 5);
    expect(d.id).not.toBe(t.id);
    expect(d.name).toBe('Push (copy)');
    expect(d.exercises[0].exerciseId).toBe('bench');
    expect(d.exercises[0].id).not.toBe(t.exercises[0].id);
  });

  it('creates a template from a workout (FR-14)', () => {
    const s = session('s', NOW, [
      { exerciseId: 'bench', sets: [set(8, 60), set(6, 62.5)] },
      { exerciseId: 'dip', sets: [set(10, 0)] },
    ]);
    const t = templateFromSession(s, 'My push', NOW);
    expect(t.name).toBe('My push');
    expect(t.exercises).toEqual([
      expect.objectContaining({ exerciseId: 'bench', plannedSets: 2, targetReps: 6, targetWeightKg: 62.5 }),
      expect.objectContaining({ exerciseId: 'dip', plannedSets: 1, targetReps: 10, targetWeightKg: undefined }),
    ]);
  });
});
