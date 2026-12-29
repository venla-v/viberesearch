import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** Device-local storage: AsyncStorage on iOS/Android, localStorage in the browser. */
export const deviceStorage = createJSONStorage(() => AsyncStorage);
