import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <Sprout className="mx-auto h-12 w-12 text-farm-600" aria-hidden="true" />
      <h1 className="mt-4 font-display text-3xl font-bold text-stone-900">
        {t('common.pageNotFoundTitle')}
      </h1>
      <p className="mt-2 text-sm text-stone-600">
        {t('common.pageNotFoundSub')}
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-farm-700"
      >
        {t('common.returnHome')}
      </Link>
    </div>
  );
}
