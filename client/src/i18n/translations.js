import en from './locales/en';
import gu from './locales/gu';
import hi from './locales/hi';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', speechLocale: 'en-IN', nativeName: 'English' },
  { code: 'gu', label: 'ગુજરાતી', speechLocale: 'gu-IN', nativeName: 'Gujarati' },
  { code: 'hi', label: 'हिन्दी', speechLocale: 'hi-IN', nativeName: 'Hindi' },
];

export const resources = {
  en: { translation: en },
  gu: { translation: gu },
  hi: { translation: hi },
};
