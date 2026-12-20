import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  MapPin,
  Star,
  Tractor,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  localizeFarmName,
  localizePlace,
  localizeProduceName,
} from '../i18n/localizeDomain';
import ProductCard from '../components/marketplace/ProductCard';
import { formatDate } from '../utils/formatters';

export default function FarmerStorefront() {
  const { t } = useTranslation();
  const { id } = useParams();
  const toast = useToast();

  const [farmerProfile, setFarmerProfile] = useState(null);
  const [products, setProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadStorefront = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/farmers/${id}`);
        if (!active) return;
        setFarmerProfile(res.data.data.farmerProfile);
        setProducts(res.data.data.products || []);
        setReviews(res.data.data.reviews || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Could not load farm storefront.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadStorefront();
    return () => {
      active = false;
    };
  }, [id, toast]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="h-44 animate-pulse rounded-3xl bg-earth-200" />
      </div>
    );
  }

  if (!farmerProfile) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-stone-900">
          {t('storefront.notFound')}
        </h1>
        <Link
          to="/marketplace"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('common.backToMarketplace')}
        </Link>
      </div>
    );
  }

  const displayFarm = localizeFarmName(farmerProfile.farmName);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-farm-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('common.backToMarketplace')}
      </Link>

      {/* Farm Hero Card */}
      <section className="mt-5 rounded-3xl border border-farm-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-farm-600 text-white shadow-sm">
              <Tractor className="h-8 w-8" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
                  {displayFarm}
                </h1>
                {farmerProfile.isApproved && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-farm-100 px-3 py-1 text-xs font-bold text-farm-800">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('common.verifiedFarm')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-stone-600">
                {t('storefront.managedBy')}{' '}
                <span className="font-semibold text-stone-800">
                  {farmerProfile.userId?.name || t('common.verifiedFarm')}
                </span>
                {farmerProfile.farmSizeAcres
                  ? ` • ${t('storefront.acres', { count: farmerProfile.farmSizeAcres })}`
                  : ''}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-sm text-stone-600">
                <MapPin className="h-4 w-4 text-farm-600" aria-hidden="true" />
                <span>
                  {localizePlace(farmerProfile.location?.district)},{' '}
                  {localizePlace(farmerProfile.location?.state)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-2xl bg-earth-50 px-5 py-3">
            <div>
              <p className="text-xs text-stone-500">{t('storefront.farmRating')}</p>
              <p className="flex items-center gap-1 font-display text-xl font-bold text-stone-900">
                <Star className="h-4 w-4 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                {farmerProfile.rating > 0 ? farmerProfile.rating.toFixed(1) : t('common.newBadge')}
              </p>
            </div>
            <div className="h-8 w-px bg-earth-200" />
            <div>
              <p className="text-xs text-stone-500">{t('storefront.activeHarvests')}</p>
              <p className="font-display text-xl font-bold text-farm-800">
                {products.length}
              </p>
            </div>
          </div>
        </div>

        {farmerProfile.bio && (
          <p className="mt-5 max-w-3xl text-sm leading-relaxed text-stone-700">
            {farmerProfile.bio}
          </p>
        )}

        {farmerProfile.certifications?.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {farmerProfile.certifications.map((cert) => (
              <span
                key={cert}
                className="inline-flex items-center gap-1 rounded-full border border-farm-200 bg-farm-50 px-3 py-1 text-xs font-semibold text-farm-800"
              >
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                {cert === 'Organic Certified' ? t('common.organicCertified') : cert}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Farm Produce Grid */}
      <section className="mt-10">
        <h2 className="font-display text-xl font-bold text-stone-900">
          {t('storefront.availableFrom', { farm: displayFarm })}
        </h2>
        {products.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-earth-300 bg-white p-8 text-center text-sm text-stone-600">
            {t('storefront.noActiveListings')}
          </div>
        ) : (
          <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Reviews */}
      {reviews.length > 0 && (
        <section className="mt-10 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('storefront.recentReviews')}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {reviews.map((rev) => (
              <div
                key={rev._id}
                className="rounded-2xl border border-earth-100 bg-earth-50/50 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-stone-900">
                    {rev.customerId?.name || t('productDetail.verifiedBuyer')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold">
                    <Star className="h-3.5 w-3.5 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                    {rev.rating}/5
                  </span>
                </div>
                {rev.productId?.name && (
                  <p className="mt-0.5 text-xs font-medium text-farm-700">
                    {t('storefront.purchasedItem', {
                      name: localizeProduceName(rev.productId.name),
                    })}
                  </p>
                )}
                {rev.comment && (
                  <p className="mt-2 text-sm text-stone-600">{rev.comment}</p>
                )}
                <p className="mt-1 text-[11px] text-stone-400">
                  {formatDate(rev.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
