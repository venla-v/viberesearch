import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en';

/**
 * NFR-7: all UI text lives in translation files. To add a language, add e.g. `fi.ts` with the same
 * keys and register it in `resources`.
 */
const resources = { en: { translation: en } } as const;
const deviceLang = getLocales()[0]?.languageCode ?? 'en';

void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLang in resources ? deviceLang : 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
