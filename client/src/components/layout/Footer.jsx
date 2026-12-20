import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-earth-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-farm-600 text-white">
              <Sprout className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-base font-bold text-farm-900">
                {t('nav.brand')}
              </p>
              <p className="text-xs text-stone-600">{t('footer.tagline')}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-sm text-stone-600">
            <Link to="/marketplace" className="hover:text-farm-700">
              {t('footer.browseProduce')}
            </Link>
            <Link to="/register" className="hover:text-farm-700">
              {t('footer.sellOnFarmDirect')}
            </Link>
            <Link to="/register" className="hover:text-farm-700">
              {t('footer.restaurantBulk')}
            </Link>
          </div>
        </div>
        <div className="mt-8 border-t border-earth-100 pt-6 text-xs text-stone-500">
          {t('footer.copyright', { year: new Date().getFullYear() })}
        </div>
      </div>
    </footer>
  );
}
