import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  Clock,
  Leaf,
  MapPin,
  Percent,
  ShoppingBasket,
  Star,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import {
  localizeCategory,
  localizeFarmName,
  localizePlace,
  localizeProduceName,
  localizeRescueReason,
  localizeUnit,
} from '../../i18n/localizeDomain';
import FlashRescueCountdown from './FlashRescueCountdown';
import {
  formatPrice,
  getFallbackProductImage,
  getFreshnessLabel,
  getPreHarvestBadgeText,
} from '../../utils/formatters';

export default function ProductCard({ product }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { addItem } = useCart();
  const toast = useToast();

  const farmerProfile = product.farmerProfileId;
  const imageSrc = product.images?.[0] || getFallbackProductImage(product.category);
  const isPreHarvest = product.listingType === 'pre_harvest';
  const isFlashRescue = product.listingType === 'flash_rescue';
  const [rescueExpired, setRescueExpired] = useState(
    () =>
      isFlashRescue &&
      (Boolean(product.isRescueExpired) ||
        !product.rescueExpiresAt ||
        new Date(product.rescueExpiresAt) <= new Date())
  );
  const freshnessText = isPreHarvest
    ? getPreHarvestBadgeText(product)
    : getFreshnessLabel(product.harvestDate);
  const hasBulkDiscounts = product.bulkDiscounts && product.bulkDiscounts.length > 0;
  const maxDiscount = hasBulkDiscounts
    ? Math.max(...product.bulkDiscounts.map((d) => d.discountPercent))
    : 0;
  const outOfStock = product.availableStock <= 0 || rescueExpired;
  const canBuy = !user || ['customer', 'restaurant'].includes(user.role);

  const displayName = localizeProduceName(product.name);
  const displayUnit = localizeUnit(product.unit);

  const handleQuickAdd = () => {
    const qty = product.minOrderQty || 1;
    const res = addItem(product, qty);
    if (res.ok) {
      toast.success(
        t('marketplace.addedToCart', {
          qty,
          unit: displayUnit,
          name: displayName,
        })
      );
    } else {
      toast.error(res.reason || 'Could not add item.');
    }
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-earth-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-farm-300 hover:shadow-md">
      <Link to={`/marketplace/${product._id}`} className="relative block aspect-[4/3] overflow-hidden bg-earth-100">
        <img
          src={imageSrc}
          alt={displayName}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.src = getFallbackProductImage(product.category);
          }}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />

        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {isFlashRescue && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
              {t('marketplace.flashDiscountPill', { pct: product.rescueDiscountPercent || 40 })}
            </span>
          )}
          {product.isOrganic && (
            <span className="inline-flex items-center gap-1 rounded-full bg-farm-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
              <Leaf className="h-3 w-3" aria-hidden="true" />
              {t('common.organic')}
            </span>
          )}
          {isFlashRescue ? (
            <FlashRescueCountdown
              expiresAt={product.rescueExpiresAt}
              onExpire={() => setRescueExpired(true)}
            />
          ) : (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-sm backdrop-blur ${
                isPreHarvest
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white/95 text-stone-800'
              }`}
            >
              <Clock
                className={`h-3 w-3 ${isPreHarvest ? 'text-indigo-100' : 'text-farm-600'}`}
                aria-hidden="true"
              />
              {freshnessText}
            </span>
          )}
        </div>

        {hasBulkDiscounts && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-harvest-400 px-2.5 py-1 text-[11px] font-bold text-stone-950 shadow-sm">
            <Percent className="h-3 w-3" aria-hidden="true" />
            {t('marketplace.upToBulkOff', { pct: maxDiscount })}
          </span>
        )}

        {outOfStock && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px]">
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-red-700 shadow">
              {t('common.outOfStock')}
            </span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
          <span className="rounded-md bg-earth-100 px-2 py-0.5 font-semibold text-earth-800">
            {localizeCategory(product.category)}
          </span>
          {product.rating > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
              <Star className="h-3.5 w-3.5 fill-harvest-400 text-harvest-500" aria-hidden="true" />
              {product.rating.toFixed(1)}
            </span>
          )}
        </div>

        <h2 className="mt-2 font-display text-lg font-bold text-stone-900 line-clamp-1">
          <Link to={`/marketplace/${product._id}`} className="hover:text-farm-700">
            {displayName}
          </Link>
        </h2>

        {farmerProfile && (
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-600">
            <span className="truncate font-medium text-stone-800">
              {localizeFarmName(farmerProfile.farmName)}
            </span>
            {farmerProfile.isApproved && (
              <BadgeCheck
                className="h-4 w-4 shrink-0 text-farm-600"
                aria-label={t('common.verifiedFarm')}
              />
            )}
          </div>
        )}

        {farmerProfile?.location && (
          <div className="mt-1 flex items-center gap-1 text-xs text-stone-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden="true" />
            <span className="truncate">
              {localizePlace(farmerProfile.location.district)},{' '}
              {localizePlace(farmerProfile.location.state)}
            </span>
            {product.distanceKm !== null && product.distanceKm !== undefined && (
              <span className="ml-auto shrink-0 font-semibold text-farm-700">
                {t('marketplace.distanceKm', { km: product.distanceKm })}
              </span>
            )}
          </div>
        )}

        {isFlashRescue && product.rescueReason && (
          <p className="mt-1 text-[11px] font-semibold text-orange-700">
            {localizeRescueReason(product.rescueReason)}
          </p>
        )}

        <div className="mt-auto flex items-end justify-between gap-2 border-t border-earth-100 pt-3.5 mt-4">
          <div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <p className="font-display text-xl font-extrabold text-farm-800">
                {formatPrice(product.pricePerUnit)}
                <span className="text-xs font-medium text-stone-500">
                  {' '}
                  / {displayUnit}
                </span>
              </p>
              {isFlashRescue && product.originalPrice > product.pricePerUnit && (
                <span className="text-xs font-semibold text-stone-400 line-through">
                  {formatPrice(product.originalPrice)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500">
              {rescueExpired
                ? t('marketplace.flashExpiredText')
                : product.availableStock <= 0
                ? t('common.unavailable')
                : isPreHarvest
                ? t('common.openCount', {
                    count: product.availableStock,
                    unit: displayUnit,
                    pct: product.reservationDepositPercent || 25,
                  })
                : t('common.availableCount', {
                    count: product.availableStock,
                    unit: displayUnit,
                  })}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {canBuy && !outOfStock && (
              <button
                type="button"
                onClick={handleQuickAdd}
                aria-label={`${isPreHarvest ? t('common.reserve') : t('common.add')} ${displayName}`}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-farm-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-farm-700"
              >
                <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isPreHarvest ? t('common.reserve') : t('common.add')}</span>
              </button>
            )}
            <Link
              to={`/marketplace/${product._id}`}
              className="inline-flex min-h-[40px] items-center rounded-xl bg-farm-50 px-3 py-2 text-xs font-bold text-farm-800 transition hover:bg-farm-100"
            >
              {t('common.view')}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
