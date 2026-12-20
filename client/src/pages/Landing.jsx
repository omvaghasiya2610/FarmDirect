import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Flame,
  Leaf,
  ShieldCheck,
  Sprout,
  Store,
  Tractor,
  TrendingUp,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function Landing() {
  const { t } = useTranslation();
  const { isAuthenticated, user } = useAuth();
  const [impactStats, setImpactStats] = useState({
    rescuedKg: 0,
    rescueOrdersDelivered: 0,
    activeFlashDealsCount: 0,
  });

  useEffect(() => {
    api
      .get('/products/impact/rescue-stats')
      .then((res) => {
        if (res.data?.data) setImpactStats(res.data.data);
      })
      .catch(() => {});
  }, []);

  const getDashboardDestination = () => {
    if (!user) return '/marketplace';
    if (user.role === 'farmer') return '/farmer/dashboard';
    if (user.role === 'admin') return '/admin';
    if (user.role === 'restaurant') return '/bulk-requests';
    return '/marketplace';
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-farm-900 via-farm-800 to-farm-900 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-farm-400/30 bg-farm-700/50 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-farm-100">
                <Leaf className="h-3.5 w-3.5 text-harvest-400" aria-hidden="true" />
                {t('landing.pill')}
              </span>
              <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                {t('landing.heroTitle')}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-farm-100/90 sm:text-lg">
                {t('landing.heroSubtitle')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                {isAuthenticated ? (
                  <Link
                    to={getDashboardDestination()}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-harvest-400 px-6 py-3 text-base font-bold text-stone-950 shadow-md transition hover:bg-harvest-500"
                  >
                    <span>{t('landing.goToWorkspace')}</span>
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-harvest-400 px-6 py-3 text-base font-bold text-stone-950 shadow-md transition hover:bg-harvest-500"
                    >
                      <span>{t('landing.joinFarmDirect')}</span>
                      <ArrowRight className="h-5 w-5" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/marketplace"
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-farm-400/40 bg-farm-800/60 px-6 py-3 text-base font-semibold text-white transition hover:bg-farm-700/70"
                    >
                      <span>{t('landing.browseMarketplace')}</span>
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 border-t border-farm-700/70 pt-6">
                <div>
                  <p className="font-display text-2xl font-bold text-harvest-400">
                    {t('landing.stat1Val')}
                  </p>
                  <p className="text-xs text-farm-200">{t('landing.stat1Label')}</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-harvest-400">
                    {t('landing.stat2Val')}
                  </p>
                  <p className="text-xs text-farm-200">{t('landing.stat2Label')}</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-harvest-400">
                    {t('landing.stat3Val')}
                  </p>
                  <p className="text-xs text-farm-200">{t('landing.stat3Label')}</p>
                </div>
              </div>
            </div>

            {/* Value Highlight Card */}
            <div className="rounded-3xl border border-farm-700/80 bg-farm-950/50 p-6 shadow-2xl backdrop-blur sm:p-8">
              <h2 className="font-display text-xl font-bold text-white">
                {t('landing.ecosystemTitle')}
              </h2>
              <div className="mt-6 space-y-4">
                <div className="flex items-start gap-4 rounded-2xl border border-farm-800 bg-farm-900/60 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-farm-600 text-white">
                    <Tractor className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white">
                      {t('landing.roleFarmerTitle')}
                    </h3>
                    <p className="mt-1 text-sm text-farm-200">
                      {t('landing.roleFarmerDesc')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl border border-farm-800 bg-farm-900/60 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-earth-600 text-white">
                    <Sprout className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white">
                      {t('landing.roleCustomerTitle')}
                    </h3>
                    <p className="mt-1 text-sm text-farm-200">
                      {t('landing.roleCustomerDesc')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-2xl border border-farm-800 bg-farm-900/60 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-harvest-500 text-stone-950">
                    <Store className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white">
                      {t('landing.roleRestaurantTitle')}
                    </h3>
                    <p className="mt-1 text-sm text-farm-200">
                      {t('landing.roleRestaurantDesc')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Explore Categories Strip */}
      <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8">
        {/* Food Waste Fighter & Micro-CSA Impact Strip */}
        <div className="mb-10 grid gap-4 rounded-3xl border border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50 to-farm-50 p-6 shadow-sm md:grid-cols-12 md:items-center">
          <div className="md:col-span-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {t('landing.rescueFighter')}
            </span>
            <p className="mt-3 font-display text-3xl font-extrabold text-stone-900 sm:text-4xl">
              {impactStats.rescuedKg}{' '}
              <span className="text-lg font-bold text-orange-800">
                {t('landing.kgRescuedLabel')}
              </span>
            </p>
            <p className="mt-1 text-xs text-stone-600">
              {t('landing.impactSub', {
                deliveries: impactStats.rescueOrdersDelivered,
                active: impactStats.activeFlashDealsCount,
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 md:col-span-7 md:justify-end">
            <Link
              to="/marketplace?listingType=flash_rescue"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700"
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
              <span>{t('landing.shopFlashRescue')}</span>
            </Link>
            <Link
              to="/marketplace?listingType=pre_harvest"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-indigo-300 bg-white px-5 py-2.5 text-sm font-bold text-indigo-800 shadow-sm transition hover:bg-indigo-50"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>{t('landing.preHarvestReservations')}</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-stone-900">
              {t('landing.shopFreshTitle')}
            </h2>
            <p className="mt-1 text-sm text-stone-600">{t('landing.shopFreshSub')}</p>
          </div>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-farm-700 hover:underline"
          >
            {t('landing.viewAllProduce')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/marketplace?category=vegetables"
            className="group rounded-2xl border border-earth-200 bg-white p-5 shadow-sm transition hover:border-farm-400 hover:shadow-md"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-farm-700">
              {t('landing.cat1Kicker')}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-stone-900 group-hover:text-farm-700">
              {t('landing.cat1Title')}
            </h3>
            <p className="mt-1 text-xs text-stone-600">{t('landing.cat1Desc')}</p>
          </Link>
          <Link
            to="/marketplace?category=fruits"
            className="group rounded-2xl border border-earth-200 bg-white p-5 shadow-sm transition hover:border-farm-400 hover:shadow-md"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-harvest-600">
              {t('landing.cat2Kicker')}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-stone-900 group-hover:text-farm-700">
              {t('landing.cat2Title')}
            </h3>
            <p className="mt-1 text-xs text-stone-600">{t('landing.cat2Desc')}</p>
          </Link>
          <Link
            to="/marketplace?category=grains"
            className="group rounded-2xl border border-earth-200 bg-white p-5 shadow-sm transition hover:border-farm-400 hover:shadow-md"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-earth-700">
              {t('landing.cat3Kicker')}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-stone-900 group-hover:text-farm-700">
              {t('landing.cat3Title')}
            </h3>
            <p className="mt-1 text-xs text-stone-600">{t('landing.cat3Desc')}</p>
          </Link>
          <Link
            to="/marketplace?isOrganic=true"
            className="group rounded-2xl border border-farm-200 bg-farm-50 p-5 shadow-sm transition hover:border-farm-500 hover:shadow-md"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-farm-700">
              {t('landing.cat4Kicker')}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-farm-900">
              {t('landing.cat4Title')}
            </h3>
            <p className="mt-1 text-xs text-farm-800/80">{t('landing.cat4Desc')}</p>
          </Link>
        </div>
      </section>

      {/* Core Platform Features */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-bold text-stone-900">
            {t('landing.whyTitle')}
          </h2>
          <p className="mt-3 text-base text-stone-600">{t('landing.whySub')}</p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-earth-200 bg-white p-6 shadow-sm">
            <ShieldCheck className="h-8 w-8 text-farm-600" aria-hidden="true" />
            <h3 className="mt-4 font-display text-lg font-bold text-stone-900">
              {t('landing.feat1Title')}
            </h3>
            <p className="mt-2 text-sm text-stone-600">{t('landing.feat1Desc')}</p>
          </div>

          <div className="rounded-2xl border border-earth-200 bg-white p-6 shadow-sm">
            <CalendarClock className="h-8 w-8 text-farm-600" aria-hidden="true" />
            <h3 className="mt-4 font-display text-lg font-bold text-stone-900">
              {t('landing.feat2Title')}
            </h3>
            <p className="mt-2 text-sm text-stone-600">{t('landing.feat2Desc')}</p>
          </div>

          <div className="rounded-2xl border border-earth-200 bg-white p-6 shadow-sm">
            <TrendingUp className="h-8 w-8 text-farm-600" aria-hidden="true" />
            <h3 className="mt-4 font-display text-lg font-bold text-stone-900">
              {t('landing.feat3Title')}
            </h3>
            <p className="mt-2 text-sm text-stone-600">{t('landing.feat3Desc')}</p>
          </div>

          <div className="rounded-2xl border border-earth-200 bg-white p-6 shadow-sm">
            <CheckCircle2 className="h-8 w-8 text-farm-600" aria-hidden="true" />
            <h3 className="mt-4 font-display text-lg font-bold text-stone-900">
              {t('landing.feat4Title')}
            </h3>
            <p className="mt-2 text-sm text-stone-600">{t('landing.feat4Desc')}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
