import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resources } from './translations';

export const LANG_STORAGE_KEY = 'farmdirect_lang';

const getInitialLanguage = () => {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && ['en', 'gu', 'hi'].includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access failures in private contexts
  }
  return 'en';
};

const syncDocumentLang = (code) => {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = code;
  }
};

const initialLang = getInitialLanguage();
syncDocumentLang(initialLang);

i18n.use(initReactI18next).init({
  resources,
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function setFarmDirectLanguage(langCode) {
  const safeCode = ['en', 'gu', 'hi'].includes(langCode) ? langCode : 'en';
  try {
    localStorage.setItem(LANG_STORAGE_KEY, safeCode);
  } catch {
    // Ignore storage errors
  }
  syncDocumentLang(safeCode);
  if (i18n.language !== safeCode) {
    i18n.changeLanguage(safeCode);
  }
  return safeCode;
}

export default i18n;
