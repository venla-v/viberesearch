import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/**
 * Local on-device database (TR-3). AsyncStorage maps to SQLite/files on native and
 * localStorage on web. Every state change is written immediately so nothing is lost
 * if the app is closed or crashes (NFR-13).
 */
export const persistStorage = createJSONStorage(() => AsyncStorage);
