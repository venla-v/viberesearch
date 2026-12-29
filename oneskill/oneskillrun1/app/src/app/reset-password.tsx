import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

/** Target of the emailed reset link: /reset-password?token=… */
export default function ResetPasswordLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <Redirect href={{ pathname: '/account', params: { mode: 'reset', token: token ?? '' } }} />;
}
