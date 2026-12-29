// Native: the session token lives in the OS keychain/keystore via expo-secure-store.
import * as SecureStore from 'expo-secure-store';

const KEY = 'liftlog.session';

export const tokenStore = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
