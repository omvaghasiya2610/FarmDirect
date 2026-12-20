import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Minus,
  Percent,
  Plus,
  ShoppingBasket,
  Tractor,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  localizeFarmName,
  localizeProduceName,
  localizeRole,
  localizeUnit,
} from '../i18n/localizeDomain';
import FlashRescueCountdown from '../components/marketplace/FlashRescueCountdown';
import { formatDate, formatPrice } from '../utils/formatters';

export default function Cart() {
  const { t } = useTranslation();
  const { isAuthenticated, user } = useAuth();
  const {
    items,
    farmGroups,
    itemsTotal,
    discountTotal,
    deliveryFeeTotal,
    grandTotal,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const navigate = useNavigate();

  const handleProceed = () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: '/checkout' } } });
      return;
    }
    navigate('/checkout');
  };

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-3xl border border-dashed border-earth-300 bg-white p-12 shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-farm-50 text-farm-600">
            <ShoppingBasket className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-stone-900">
            {t('cart.emptyTitle')}
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {t('cart.emptySub')}
          </p>
          <Link
            to="/marketplace"
            className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-farm-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-farm-700"
          >
            <span>{t('cart.browseMarketplace')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
            {t('cart.title')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {t('cart.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t('cart.clearCart')}
        </button>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Per-Farm Line Items */}
        <div className="space-y-6 lg:col-span-8">
          {farmGroups.map((group) => {
            const amountToFreeDelivery = Math.max(0, 500 - group.netItemsTotal);
            return (
              <section
                key={group.farmerId}
                className="overflow-hidden rounded-3xl border border-earth-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-earth-100 bg-farm-50/60 px-5 py-3.5">
                  <div className="flex items-center gap-2 font-display font-bold text-farm-900">
                    <Tractor className="h-4 w-4 text-farm-700" aria-hidden="true" />
                    <span>{localizeFarmName(group.farmName)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Truck className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                    {group.deliveryFee === 0 ? (
                      <span className="text-farm-700">{t('cart.freeDelivery')}</span>
                    ) : (
                      <span className="text-stone-600">
                        {t('cart.addForFreeDelivery', {
                          amount: formatPrice(amountToFreeDelivery),
                        })}
                      </span>
                    )}
                  </div>
                </div>

                <ul className="divide-y divide-earth-100">
                  {group.items.map((item) => {
                    const itemDisplayName = localizeProduceName(item.name);
                    const itemDisplayUnit = localizeUnit(item.unit);
                    return (
                    <li
                      key={item.productId}
                      className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-4">
                        <img
                          src={item.image}
                          alt={itemDisplayName}
                          className="h-20 w-20 shrink-0 rounded-2xl object-cover"
                        />
                        <div>
                          <Link
                            to={`/marketplace/${item.productId}`}
                            className="font-display text-base font-bold text-stone-900 hover:text-farm-700"
                          >
                            {itemDisplayName}
                          </Link>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {t('cart.perUnitMeta', {
                              price: formatPrice(item.pricePerUnit),
                              unit: itemDisplayUnit,
                              min: item.minOrderQty,
                              stock: item.availableStock,
                            })}
                          </p>
                          {item.discountPercent > 0 && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-harvest-100 px-2.5 py-0.5 text-[11px] font-bold text-harvest-600">
                              <Percent className="h-3 w-3" aria-hidden="true" />
                              {t('cart.bulkApplied', { pct: item.discountPercent })}
                            </span>
                          )}
                          {item.listingType === 'pre_harvest' && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                              {t('cart.preHarvestPill', {
                                date: formatDate(item.expectedHarvestDate),
                                pct: item.reservationDepositPercent || 25,
                              })}
                            </span>
                          )}
                          {item.listingType === 'flash_rescue' && (
                            <span className="mt-1.5 inline-flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-orange-800">
                                {t('cart.flashRescuePill', {
                                  pct: item.rescueDiscountPercent || 40,
                                })}
                              </span>
                              <FlashRescueCountdown expiresAt={item.rescueExpiresAt} />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <div className="flex items-center rounded-xl border border-stone-300 bg-earth-50/40">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.productId, item.quantity - 1)
                            }
                            disabled={item.quantity <= (item.minOrderQty || 1)}
                            aria-label={`- ${itemDisplayName}`}
                            className="flex h-10 w-10 items-center justify-center text-stone-700 disabled:opacity-35"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            aria-label={itemDisplayName}
                            min={item.minOrderQty || 1}
                            max={item.availableStock}
                            value={item.quantity}
                            onChange={(e) =>
                              updateQuantity(item.productId, Number(e.target.value))
                            }
                            className="w-14 bg-transparent text-center text-sm font-bold text-stone-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.productId, item.quantity + 1)
                            }
                            disabled={item.quantity >= item.availableStock}
                            aria-label={`+ ${itemDisplayName}`}
                            className="flex h-10 w-10 items-center justify-center text-stone-700 disabled:opacity-35"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="min-w-[90px] text-right">
                          <p className="font-display text-base font-extrabold text-stone-900">
                            {formatPrice(item.lineSubtotal)}
                          </p>
                          {item.lineDiscount > 0 && (
                            <p className="text-xs text-stone-400 line-through">
                              {formatPrice(item.lineGross)}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          aria-label={`${t('common.remove')} ${itemDisplayName}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Order Summary Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-lg font-bold text-stone-900">
              {t('cart.summaryTitle')}
            </h2>

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between text-stone-600">
                <dt>{t('cart.produceSubtotalFarms', { count: farmGroups.length })}</dt>
                <dd className="font-semibold text-stone-900">
                  {formatPrice(itemsTotal)}
                </dd>
              </div>

              {discountTotal > 0 && (
                <div className="flex justify-between text-farm-700">
                  <dt>{t('cart.bulkDiscounts')}</dt>
                  <dd className="font-bold">−{formatPrice(discountTotal)}</dd>
                </div>
              )}

              <div className="flex justify-between text-stone-600">
                <dt>{t('cart.farmDelivery')}</dt>
                <dd className="font-semibold text-stone-900">
                  {deliveryFeeTotal === 0 ? (
                    <span className="text-farm-700">{t('common.free')}</span>
                  ) : (
                    formatPrice(deliveryFeeTotal)
                  )}
                </dd>
              </div>

              <div className="flex justify-between border-t border-earth-100 pt-3 text-base font-extrabold text-stone-900">
                <dt>{t('cart.estimatedTotal')}</dt>
                <dd className="font-display text-xl text-farm-800">
                  {formatPrice(grandTotal)}
                </dd>
              </div>
            </dl>

            {user && !['customer', 'restaurant'].includes(user.role) ? (
              <div className="mt-5 rounded-xl border border-amber-200 bg-harvest-50 p-3 text-xs font-medium text-amber-900">
                {t('cart.buyerAccountNotice', { role: localizeRole(user.role) })}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleProceed}
                className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-farm-700"
              >
                <span>
                  {isAuthenticated ? t('cart.proceedCheckout') : t('cart.signInToCheckout')}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <Link
              to="/marketplace"
              className="mt-3 block text-center text-xs font-semibold text-farm-700 hover:underline"
            >
              {t('cart.continueShopping')}
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
