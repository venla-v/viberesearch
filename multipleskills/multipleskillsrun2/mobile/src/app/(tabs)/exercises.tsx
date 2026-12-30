import { router } from 'expo-router';
import { Screen } from '@/components/ui';
import { ExerciseList } from '@/components/ExercisePicker';

export default function ExercisesScreen() {
  return (
    <Screen scroll={false}>
      <ExerciseList onPick={(e) => router.push({ pathname: '/exercise/[id]', params: { id: e.id } })} />
    </Screen>
  );
}
