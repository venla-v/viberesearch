import Constants from 'expo-constants';

interface Extra {
  variant: 'development' | 'preview' | 'production';
  apiUrl: string;
  privacyPolicyUrl: string;
  googleWebClientId: string;
  googleIosClientId: string;
  sentryDsn: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Extra>;

export const appConfig: Extra = {
  variant: extra.variant ?? 'development',
  apiUrl: (extra.apiUrl ?? 'http://localhost:3000').replace(/\/$/, ''),
  privacyPolicyUrl: extra.privacyPolicyUrl ?? '',
  googleWebClientId: extra.googleWebClientId ?? '',
  googleIosClientId: extra.googleIosClientId ?? '',
  sentryDsn: extra.sentryDsn ?? '',
};
