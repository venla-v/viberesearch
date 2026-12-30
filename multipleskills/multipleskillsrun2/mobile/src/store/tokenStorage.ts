import * as SecureStore from 'expo-secure-store';

/** Native: the session token lives in the Keychain / Android Keystore. */
const KEY = 'gymlog.account';

export const tokenStorage = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (v: string) => SecureStore.setItemAsync(KEY, v),
  remove: () => SecureStore.deleteItemAsync(KEY),
};
