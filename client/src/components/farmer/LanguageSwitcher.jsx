import React from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES } from '../../i18n/translations';
import { setFarmDirectLanguage } from '../../i18n';
import { useAuth } from '../../context/AuthContext';

export default function LanguageSwitcher({ compact = false }) {
  const { i18n, t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const activeLang = ['en', 'gu', 'hi'].includes(i18n.language)
    ? i18n.language
    : 'en';

  const handleSelect = (code) => {
    setFarmDirectLanguage(code);
    if (user) {
      updateProfile({ preferredLanguage: code }).catch(() => {});
    }
  };

  return (
    <div
      role="group"
      aria-label={t('languageLabel')}
      className="inline-flex items-center gap-1 rounded-xl border border-earth-200 bg-white p-1 shadow-sm"
    >
      {!compact && (
        <span className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-stone-500">
          <Globe className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
          <span className="hidden sm:inline">{t('languageLabel')}:</span>
        </span>
      )}
      {SUPPORTED_LANGUAGES.map((lang) => {
        const selected = activeLang === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            aria-pressed={selected}
            onClick={() => handleSelect(lang.code)}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold transition ${
              selected
                ? 'bg-farm-600 text-white shadow-sm'
                : 'text-stone-700 hover:bg-earth-100'
            }`}
          >
            {lang.label}
          </button>
        );
      })}
    </div>
  );
}
