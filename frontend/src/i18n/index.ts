import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

export type AppLanguage = 'ru' | 'en';

const LANG_KEY = 'home_routine.lang';

// Dictionaries are lazy-loaded per language to keep the initial bundle small.
const loaders: Record<AppLanguage, () => Promise<{ default: unknown }>> = {
  ru: () => import('./ru.json'),
  en: () => import('./en.json'),
};

export function getStoredLanguage(): AppLanguage {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    return stored === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
}

async function loadLanguage(lng: AppLanguage): Promise<void> {
  if (i18n.hasResourceBundle(lng, 'translation')) return;
  const bundle = await loaders[lng]();
  i18n.addResourceBundle(lng, 'translation', bundle.default, true, true);
}

export async function changeLanguage(lng: AppLanguage): Promise<void> {
  await loadLanguage(lng);
  try {
    localStorage.setItem(LANG_KEY, lng);
  } catch {
    // storage unavailable — the choice just won't persist
  }
  await i18n.changeLanguage(lng);
}

/**
 * Initializes i18next and awaits the active dictionary so the first render
 * already has real translations (no raw-key flash).
 */
export async function initI18n(): Promise<void> {
  i18n.use(initReactI18next).init({
    lng: getStoredLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
  await loadLanguage(getStoredLanguage());
}
