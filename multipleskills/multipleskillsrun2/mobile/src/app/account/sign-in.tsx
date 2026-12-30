import { useLocalSearchParams } from 'expo-router';
import { AuthForm } from '@/components/AuthForm';
import { Screen } from '@/components/ui';

export default function SignIn() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  return <Screen><AuthForm mode="sign-in" initialEmail={email} /></Screen>;
}
