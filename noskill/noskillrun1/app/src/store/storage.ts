import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Local on-device storage (TR-3, FR-31). On web AsyncStorage uses
 * localStorage; on iOS/Android it uses the native key-value store.
 * Each slice of state has its own key, so logging a set rewrites only the
 * small active-workout entry, not years of history (NFR-11).
 */
const PREFIX = 'liftlog:v1:';

export async function loadSlice<T>(name: string): Promise<T | undefined> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + name);
    return raw == null ? undefined : (JSON.parse(raw) as T);
  } catch (e) {
    console.warn(`[storage] could not read ${name}`, e);
    return undefined;
  }
}

export async function saveSlice(name: string, value: unknown): Promise<void> {
  try {
    if (value === undefined || value === null) await AsyncStorage.removeItem(PREFIX + name);
    else await AsyncStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch (e) {
    console.error(`[storage] could not write ${name}`, e);
  }
}

export async function clearAll(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  await AsyncStorage.multiRemove(keys);
}
