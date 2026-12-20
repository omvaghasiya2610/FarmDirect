import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Calendar,
  Leaf,
  MapPin,
  PackageCheck,
  Percent,
  QrCode,
  ShoppingBasket,
  Star,
  Store,
  Tractor,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import {
  localizeCategory,
  localizeFarmName,
  localizePlace,
  localizeProduceName,
  localizeRescueReason,
  localizeUnit,
} from '../i18n/localizeDomain';
import TraceabilityQrModal from '../components/common/TraceabilityQrModal';
import FlashRescueCountdown from '../components/marketplace/FlashRescueCountdown';
import {
  formatDate,
  formatHarvestStatusLabel,
  formatPrice,
  getFallbackProductImage,
  getFreshnessLabel,
  getPreHarvestBadgeText,
} from '../utils/formatters';
import { computeBatchCode, formatFarmLocation } from '../utils/traceability';

export default function ProductDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { user } = useAuth();
  const { addItem } = useCart();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);
  const [flashExpired, setFlashExpired] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/products/${id}`);
        if (!active) return;
        const prod = res.data.data.product;
        setProduct(prod);
        setReviews(res.data.data.reviews || []);
        setSelectedImage(
          prod.images?.[0] || getFallbackProductImage(prod.category)
        );
        setQuantity(prod.minOrderQty || 1);
      } catch (err) {
        if (active) {
          toast.error(err.message || 'Product could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDetail();
    return () => {
      active = false;
    };
  }, [id, toast]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-[4/3] animate-pulse rounded-3xl bg-earth-200" />
          <div className="space-y-4">
            <div className="h-8 w-2/3 animate-pulse rounded bg-earth-200" />
            <div className="h-6 w-1/3 animate-pulse rounded bg-earth-200" />
            <div className="h-32 animate-pulse rounded-2xl bg-earth-200" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-stone-900">
          {t('productDetail.notFound')}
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

  const farmerProfile = product.farmerProfileId;
  const displayName = localizeProduceName(product.name);
  const displayUnit = localizeUnit(product.unit);
  const sortedTiers = [...(product.bulkDiscounts || [])].sort(
    (a, b) => a.minQty - b.minQty
  );

  // Determine applicable bulk discount for current preview quantity
  const activeTier = [...sortedTiers]
    .reverse()
    .find((tier) => quantity >= tier.minQty);
  const discountPercent = activeTier ? activeTier.discountPercent : 0;
  const effectiveUnitPrice =
    product.pricePerUnit * (1 - discountPercent / 100);
  const estimatedTotal = effectiveUnitPrice * quantity;

  const images =
    product.images && product.images.length > 0
      ? product.images
      : [getFallbackProductImage(product.category)];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-farm-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('common.backToMarketplace')}
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        {/* Image Gallery */}
        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-3xl border border-earth-200 bg-white shadow-sm">
            <img
              src={selectedImage}
              alt={displayName}
              onError={(e) => {
                e.currentTarget.src = getFallbackProductImage(product.category);
              }}
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {images.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedImage(imgUrl)}
                  className={`h-20 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    selectedImage === imgUrl
                      ? 'border-farm-600'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${displayName} ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info & Order Preview */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-earth-100 px-3 py-1 text-xs font-bold text-earth-800">
                {localizeCategory(product.category)}
              </span>
              {product.isOrganic && (
                <span className="inline-flex items-center gap-1 rounded-full bg-farm-100 px-3 py-1 text-xs font-bold text-farm-800">
                  <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('common.organicCertified')}
                </span>
              )}
              {product.listingType === 'flash_rescue' ? (
                <FlashRescueCountdown
                  expiresAt={product.rescueExpiresAt}
                  onExpire={() => setFlashExpired(true)}
                />
              ) : (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                    product.listingType === 'pre_harvest'
                      ? 'bg-indigo-100 text-indigo-900'
                      : 'bg-harvest-50 text-harvest-600'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {product.listingType === 'pre_harvest'
                    ? getPreHarvestBadgeText(product)
                    : getFreshnessLabel(product.harvestDate)}
                </span>
              )}
            </div>

            <h1 className="mt-4 font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
              {displayName}
            </h1>

            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <span className="font-display text-3xl font-extrabold text-farm-700">
                {formatPrice(effectiveUnitPrice)}
              </span>
              <span className="text-sm font-medium text-stone-500">
                / {displayUnit}
              </span>
              {product.listingType === 'flash_rescue' &&
              product.originalPrice > product.pricePerUnit ? (
                <>
                  <span className="ml-2 text-base text-stone-400 line-through">
                    {formatPrice(product.originalPrice)}
                  </span>
                  <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-extrabold text-orange-800">
                    {t('productDetail.saveRescueBadge', {
                      pct: product.rescueDiscountPercent || 40,
                    })}
                  </span>
                </>
              ) : (
                discountPercent > 0 && (
                  <span className="ml-2 text-sm text-stone-400 line-through">
                    {formatPrice(product.pricePerUnit)}
                  </span>
                )
              )}
            </div>

            {product.listingType === 'flash_rescue' && (
              <div className="mt-4 rounded-2xl border border-orange-200 bg-orange-50/80 p-3.5 text-xs text-orange-950">
                <p className="font-bold text-orange-900">
                  {t('productDetail.flashFighterTitle')} &bull;{' '}
                  {localizeRescueReason(product.rescueReason)}
                </p>
                <p className="mt-1 text-orange-800">
                  {product.isExpired || flashExpired
                    ? t('productDetail.flashExpiredNote')
                    : t('productDetail.flashActiveNote')}
                </p>
              </div>
            )}

            <p className="mt-4 text-sm leading-relaxed text-stone-600">
              {product.description || t('productDetail.defaultDesc')}
            </p>

            {/* Stock & Harvest Metadata */}
            <dl className="mt-6 grid grid-cols-2 gap-4 rounded-2xl border border-earth-100 bg-earth-50/70 p-4 text-sm">
              <div>
                <dt className="text-xs text-stone-500">{t('productDetail.availableStock')}</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-bold text-stone-900">
                  <PackageCheck className="h-4 w-4 text-farm-600" aria-hidden="true" />
                  {product.availableStock} {displayUnit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">{t('productDetail.minOrder')}</dt>
                <dd className="mt-0.5 font-bold text-stone-900">
                  {product.minOrderQty} {displayUnit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">
                  {product.listingType === 'pre_harvest'
                    ? t('productDetail.expectedHarvestDate')
                    : t('productDetail.harvestDate')}
                </dt>
                <dd className="mt-0.5 font-semibold text-stone-900">
                  {formatDate(
                    product.listingType === 'pre_harvest'
                      ? product.expectedHarvestDate || product.harvestDate
                      : product.harvestDate
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">{t('productDetail.buyerRating')}</dt>
                <dd className="mt-0.5 flex items-center gap-1 font-semibold text-stone-900">
                  <Star className="h-4 w-4 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                  {product.rating > 0
                    ? `${product.rating.toFixed(1)} (${product.totalReviews})`
                    : t('common.newListing')}
                </dd>
              </div>
            </dl>

            {product.listingType === 'pre_harvest' && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wide text-indigo-800">
                    {t('productDetail.microCsaTitle')}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-indigo-800 shadow-sm">
                    {t('productDetail.statusPrefix')} {formatHarvestStatusLabel(product.harvestStatus)}
                  </span>
                </div>
                <p className="mt-1.5 text-indigo-900">
                  {t('productDetail.microCsaDesc', {
                    pct: product.reservationDepositPercent || 25,
                  })}{' '}
                  {product.reservedStock > 0
                    ? t('productDetail.alreadyReserved', {
                        qty: product.reservedStock,
                        unit: displayUnit,
                      })
                    : ''}
                </p>
              </div>
            )}

            {/* Quantity & Order Actions */}
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="detail-qty"
                    className="block text-xs font-semibold text-stone-600"
                  >
                    {t('productDetail.quantityLabel', { unit: displayUnit })}
                  </label>
                  <input
                    id="detail-qty"
                    type="number"
                    min={product.minOrderQty || 1}
                    max={Math.max(product.availableStock, product.minOrderQty || 1)}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(product.minOrderQty || 1, Number(e.target.value) || 1))
                    }
                    className="mt-1 w-32 rounded-xl border border-stone-300 px-3 py-2 text-sm font-bold text-stone-900"
                  />
                </div>
                <div className="text-right">
                  <p className="text-xs text-stone-500">
                    {t('productDetail.estimatedSubtotal')}
                    {discountPercent > 0 &&
                      ` ${t('productDetail.bulkDiscountApplied', { pct: discountPercent })}`}
                  </p>
                  <p className="font-display text-2xl font-extrabold text-stone-900">
                    {formatPrice(estimatedTotal)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={
                    product.availableStock <= 0 ||
                    product.isExpired ||
                    flashExpired ||
                    (user && !['customer', 'restaurant'].includes(user.role))
                  }
                  onClick={() => {
                    const res = addItem(product, quantity);
                    if (res.ok) {
                      toast.success(
                        t('marketplace.addedToCart', {
                          qty: quantity,
                          unit: displayUnit,
                          name: displayName,
                        })
                      );
                    } else {
                      toast.error(res.reason || 'Could not add item to cart.');
                    }
                  }}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-farm-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {product.isExpired || flashExpired
                      ? t('productDetail.flashExpiredBtn')
                      : product.availableStock > 0
                      ? user && !['customer', 'restaurant'].includes(user.role)
                        ? t('productDetail.buyerAccountReq')
                        : product.listingType === 'pre_harvest'
                        ? t('productDetail.reserveFutureCrop')
                        : t('productDetail.addToCart')
                      : t('common.outOfStock')}
                  </span>
                </button>

                {(!user || user.role === 'restaurant') && (
                  <Link
                    to={`/bulk-requests?productId=${product._id}`}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-farm-300 bg-farm-50 px-4 py-3 text-sm font-bold text-farm-800 transition hover:bg-farm-100"
                  >
                    <Store className="h-4 w-4" aria-hidden="true" />
                    <span>{t('productDetail.bulkQuoteBtn')}</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Tiered Bulk Discounts */}
            {sortedTiers.length > 0 && (
              <div className="mt-6 rounded-2xl border border-amber-200 bg-harvest-50/70 p-4">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                  <Percent className="h-4 w-4 text-harvest-600" aria-hidden="true" />
                  {t('productDetail.tieredDiscountsTitle')}
                </h2>
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  {sortedTiers.map((tier) => (
                    <div
                      key={tier.minQty}
                      className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs shadow-sm"
                    >
                      <span className="font-semibold text-stone-800">
                        {tier.minQty}+ {displayUnit}
                      </span>
                      <span className="font-bold text-farm-700">
                        -{tier.discountPercent}% (
                        {formatPrice(
                          product.pricePerUnit * (1 - tier.discountPercent / 100)
                        )}
                        /{displayUnit})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Harvest Traceability Batch Badge */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-farm-200 bg-farm-50/70 p-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-farm-700">
                  {t('productDetail.batchTitle')}
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-stone-900">
                  {product.batchCode ||
                    computeBatchCode({
                      productId: product._id,
                      farmerId: product.farmerId?._id || product.farmerId,
                      harvestDate: product.harvestDate,
                    })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-farm-300 bg-white px-3.5 py-2 text-xs font-bold text-farm-800 shadow-sm hover:bg-farm-100"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>{t('productDetail.viewQrBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Farmer Profile & Customer Reviews */}
      <div className="mt-10 grid gap-8 lg:grid-cols-12">
        {farmerProfile && (
          <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-farm-100 text-farm-700">
                  <Tractor className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display text-lg font-bold text-stone-900">
                      {localizeFarmName(farmerProfile.farmName)}
                    </h2>
                    {farmerProfile.isApproved && (
                      <BadgeCheck
                        className="h-5 w-5 text-farm-600"
                        aria-label={t('common.verifiedFarm')}
                      />
                    )}
                  </div>
                  <p className="text-xs text-stone-500">
                    {t('productDetail.grownBy', {
                      name: product.farmerId?.name || t('common.verifiedFarm'),
                    })}
                  </p>
                </div>
              </div>
              {farmerProfile.rating > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-harvest-50 px-2.5 py-1 text-xs font-bold text-stone-900">
                  <Star className="h-3.5 w-3.5 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                  {farmerProfile.rating.toFixed(1)}
                </span>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2 text-sm text-stone-600">
              <MapPin className="h-4 w-4 text-farm-600" aria-hidden="true" />
              <span>
                {localizePlace(farmerProfile.location?.district)},{' '}
                {localizePlace(farmerProfile.location?.state)}
              </span>
            </div>

            {farmerProfile.bio && (
              <p className="mt-3 text-sm text-stone-600">{farmerProfile.bio}</p>
            )}

            {farmerProfile.certifications?.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {farmerProfile.certifications.map((cert) => (
                  <span
                    key={cert}
                    className="inline-flex items-center gap-1 rounded-full border border-farm-200 bg-farm-50 px-2.5 py-1 text-xs font-semibold text-farm-800"
                  >
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    {cert === 'Organic Certified' ? t('common.organicCertified') : cert}
                  </span>
                ))}
              </div>
            )}

            <Link
              to={`/farmers/${farmerProfile._id}`}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-farm-300 bg-farm-50 px-4 py-2 text-sm font-bold text-farm-800 transition hover:bg-farm-100"
            >
              {t('productDetail.visitStorefront')}
            </Link>
          </section>
        )}

        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('productDetail.reviewsTitle', { count: reviews.length })}
          </h2>

          {reviews.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-earth-50 p-6 text-center text-sm text-stone-500">
              {t('productDetail.noReviews')}
            </p>
          ) : (
            <ul className="mt-4 space-y-4">
              {reviews.map((rev) => (
                <li
                  key={rev._id}
                  className="rounded-2xl border border-earth-100 bg-earth-50/50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">
                      {rev.customerId?.name || t('productDetail.verifiedBuyer')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-stone-800">
                      <Star className="h-3.5 w-3.5 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                      {rev.rating} / 5
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="mt-2 text-sm text-stone-600">{rev.comment}</p>
                  )}
                  <p className="mt-1.5 text-[11px] text-stone-400">
                    {formatDate(rev.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <TraceabilityQrModal
        item={
          qrOpen && product
            ? {
                productId: product._id,
                productName: product.name,
                farmerId: product.farmerId?._id || product.farmerId,
                farmName: farmerProfile?.farmName || product.farmerId?.name,
                locationText: formatFarmLocation(farmerProfile),
                harvestDate: product.harvestDate,
                isOrganic: Boolean(product.isOrganic),
                batchCode: product.batchCode,
              }
            : null
        }
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
