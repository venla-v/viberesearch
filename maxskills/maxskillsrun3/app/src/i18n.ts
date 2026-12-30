// Gettext-style: the English text is the key. To add a language, add a dictionary and pick it by locale.
type Dict = Record<string, string>;
const dictionaries: Record<string, Dict> = { en: {} };
let current: Dict = dictionaries.en;

export const setLanguage = (lang: string) => (current = dictionaries[lang] ?? dictionaries.en);

// t('Hello {name}', { name }) — placeholders keep word order translatable.
export function t(text: string, vars?: Record<string, string | number>): string {
  const s = current[text] ?? text;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s;
}
