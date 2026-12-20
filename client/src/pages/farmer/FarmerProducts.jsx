import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Leaf,
  Package,
  Plus,
  Sprout,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import LanguageSwitcher from '../../components/farmer/LanguageSwitcher';
import ProductFormModal from '../../components/farmer/ProductFormModal';
import {
  localizeCategory,
  localizeProduceName,
  localizeUnit,
} from '../../i18n/localizeDomain';
import {
  formatDate,
  formatHarvestStatusLabel,
  formatPrice,
  getFallbackProductImage,
  getPreHarvestBadgeText,
} from '../../utils/formatters';

export default function FarmerProducts() {
  const { t } = useTranslation();
  const toast = useToast();
  const deleteDialogRef = useRef(null);
  const deleteCancelRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    active: 0,
    lowStock: 0,
    outOfStock: 0,
  });
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deletingTarget, setDeletingTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [reservations, setReservations] = useState([]);
  const [updatingHarvestId, setUpdatingHarvestId] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, resvRes] = await Promise.all([
        api.get('/products/farmer/mine'),
        api.get('/orders/farmer', { params: { orderType: 'pre_harvest' } }).catch(() => null),
      ]);
      setProducts(prodRes.data.data.products || []);
      setSummary(prodRes.data.data.summary || {});
      setReservations(resvRes?.data?.data?.orders || []);
    } catch (err) {
      toast.error(err.message || 'Could not load your listings.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const handleHarvestStatusChange = async (productId, nextHarvestStatus) => {
    setUpdatingHarvestId(productId);
    try {
      const res = await api.patch(`/products/${productId}/harvest-status`, {
        harvestStatus: nextHarvestStatus,
      });
      toast.success(res.data.message || 'Harvest status updated & buyers notified!');
      await loadProducts();
    } catch (err) {
      toast.error(err.message || 'Could not update harvest status.');
    } finally {
      setUpdatingHarvestId('');
    }
  };

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleSaveProduct = async (payload, productId) => {
    if (productId) {
      await api.put(`/products/${productId}`, payload);
      toast.success('Product listing updated.');
    } else {
      await api.post('/products', payload);
      toast.success('New product published to Marketplace!');
    }
    await loadProducts();
  };

  const handleToggleActive = async (product) => {
    try {
      await api.put(`/products/${product._id}`, {
        isActive: !product.isActive,
      });
      toast.info(
        !product.isActive ? 'Listing is now live in marketplace.' : 'Listing paused.'
      );
      await loadProducts();
    } catch (err) {
      toast.error(err.message || 'Could not update listing status.');
    }
  };

  const openDeleteConfirm = (product) => {
    setDeletingTarget(product);
    deleteDialogRef.current?.showModal();
    deleteCancelRef.current?.focus();
  };

  const closeDeleteConfirm = () => {
    if (deleteDialogRef.current) {
      deleteDialogRef.current.returnValue = '';
      if (deleteDialogRef.current.open) deleteDialogRef.current.close();
    }
    setDeletingTarget(null);
  };

  const confirmDelete = async () => {
    if (!deletingTarget) return;
    setIsDeleting(true);
    try {
      const res = await api.delete(`/products/${deletingTarget._id}`);
      toast.success(res.data.message || 'Listing removed.');
      closeDeleteConfirm();
      await loadProducts();
    } catch (err) {
      toast.error(err.message || 'Could not delete product.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
            {t('farmer.myFarmProduce')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {t('farmer.myFarmProduceSub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setIsModalOpen(true);
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-farm-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('farmer.addProductBtn')}</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-earth-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-stone-500">{t('farmer.statTotalListings')}</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-stone-900">
            {summary.total || 0}
          </p>
        </div>
        <div className="rounded-2xl border border-farm-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-stone-500">{t('farmer.statActiveInStore')}</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-farm-700">
            {summary.active || 0}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-harvest-50/70 p-4 shadow-sm">
          <p className="text-xs font-medium text-amber-800">{t('farmer.statLowStock')}</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-harvest-600">
            {summary.lowStock || 0}
          </p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4 shadow-sm">
          <p className="text-xs font-medium text-red-700">{t('farmer.statOutOfStock')}</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-red-700">
            {summary.outOfStock || 0}
          </p>
        </div>
      </div>

      {/* View Mode Switcher: All Produce vs Crop Reservations */}
      <div
        className="mt-6 flex flex-wrap gap-2 border-b border-earth-200 pb-3"
        role="tablist"
        aria-label="Farmer product views"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'all'}
          onClick={() => setActiveTab('all')}
          className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'all'
              ? 'bg-farm-600 text-white shadow-sm'
              : 'border border-earth-200 bg-white text-stone-700 hover:bg-earth-50'
          }`}
        >
          {t('farmer.tabAllProduce', { count: products.length })}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reservations'}
          onClick={() => setActiveTab('reservations')}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'reservations'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
          }`}
        >
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          {t('farmer.tabCropReservations', {
            count: products.filter((p) => p.listingType === 'pre_harvest').length,
          })}
        </button>
      </div>

      {/* Crop Reservations Dedicated View */}
      {activeTab === 'reservations' && (
        <section className="mt-6 space-y-6">
          {products.filter((p) => p.listingType === 'pre_harvest').length === 0 ? (
            <div className="rounded-3xl border border-dashed border-indigo-300 bg-white p-10 text-center">
              <Sprout className="mx-auto h-10 w-10 text-indigo-500" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold text-stone-900">
                {t('farmer.noPreHarvestTitle')}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                {t('farmer.noPreHarvestSub')}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {products
                .filter((p) => p.listingType === 'pre_harvest')
                .map((crop) => {
                  const cropUnit = localizeUnit(crop.unit);
                  return (
                  <article
                    key={crop._id}
                    className="rounded-3xl border border-indigo-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900">
                          {getPreHarvestBadgeText(crop)}
                        </span>
                        <h2 className="mt-2 font-display text-lg font-bold text-stone-900">
                          {localizeProduceName(crop.name)}
                        </h2>
                        <p className="text-xs text-stone-500">
                          {t('farmer.expectedHarvestLabel', {
                            date: formatDate(crop.expectedHarvestDate),
                            pct: crop.reservationDepositPercent || 25,
                            price: formatPrice(crop.pricePerUnit),
                            unit: cropUnit,
                          })}
                        </p>
                      </div>
                      <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800">
                        {formatHarvestStatusLabel(crop.harvestStatus)}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-earth-50 p-3 text-xs">
                      <div>
                        <span className="text-stone-500">{t('farmer.reservedByBuyers')}</span>
                        <p className="mt-0.5 font-display text-base font-extrabold text-indigo-800">
                          {crop.reservedStock || 0} {cropUnit}
                        </p>
                      </div>
                      <div>
                        <span className="text-stone-500">{t('farmer.openFutureCapacity')}</span>
                        <p className="mt-0.5 font-display text-base font-extrabold text-farm-800">
                          {crop.availableStock} {cropUnit}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-stone-600">
                        {t('farmer.updateHarvestProgress')}
                      </span>
                      {['scheduled', 'harvesting', 'ready_to_ship'].map((stage) => (
                        <button
                          key={stage}
                          type="button"
                          disabled={
                            updatingHarvestId === crop._id ||
                            crop.harvestStatus === stage
                          }
                          onClick={() => handleHarvestStatusChange(crop._id, stage)}
                          className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-bold transition ${
                            crop.harvestStatus === stage
                              ? 'bg-indigo-600 text-white'
                              : 'border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                          }`}
                        >
                          {formatHarvestStatusLabel(stage)}
                        </button>
                      ))}
                    </div>
                  </article>
                  );
                })}
            </div>
          )}

          {reservations.length > 0 && (
            <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
              <h3 className="font-display text-base font-bold text-stone-900">
                {t('farmer.buyerBookingsTitle', { count: reservations.length })}
              </h3>
              <ul className="mt-3 divide-y divide-earth-100 text-xs">
                {reservations.map((ord) => (
                  <li
                    key={ord._id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <Link
                        to={`/orders/${ord._id}`}
                        className="font-bold text-farm-700 hover:underline"
                      >
                        {ord.orderNumber}
                      </Link>{' '}
                      &bull; {ord.customerId?.businessName || ord.customerId?.name}
                      <p className="text-stone-500">
                        {ord.items
                          ?.map(
                            (i) =>
                              `${localizeProduceName(i.name)} (${i.quantity} ${localizeUnit(i.unit)})`
                          )
                          .join(', ')}{' '}
                        &bull; {t('bulk.deliveryPrefix')} {formatDate(ord.deliverySlot?.date)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-stone-900">
                        {t('farmer.dueNowLabel', {
                          amount: formatPrice(ord.totals?.grandTotal),
                        })}
                      </span>
                      {ord.paymentPlan?.remainingBalanceOnHarvest > 0 && (
                        <p className="text-[11px] font-semibold text-indigo-700">
                          {t('farmer.balanceOnHarvestLabel', {
                            amount: formatPrice(ord.paymentPlan.remainingBalanceOnHarvest),
                          })}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Responsive Table or Empty State */}
      {activeTab === 'all' && (
      <div className="mt-6">
        {loading ? (
          <div className="h-64 animate-pulse rounded-3xl border border-earth-200 bg-white" />
        ) : products.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
            <Package className="mx-auto h-12 w-12 text-farm-500" aria-hidden="true" />
            <h2 className="mt-3 font-display text-xl font-bold text-stone-900">
              {t('farmer.noListingsTitle')}
            </h2>
            <p className="mt-1.5 text-sm text-stone-600">
              {t('farmer.noListingsSub')}
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setIsModalOpen(true);
              }}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-farm-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('farmer.listFirstHarvest')}
            </button>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="farmer-products-caption"
            className="table-wrapper rounded-3xl border border-earth-200 bg-white shadow-sm"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('farmer.colCategory')),
                '--label-3': JSON.stringify(t('farmer.colPrice')),
                '--label-4': JSON.stringify(t('farmer.colStock')),
                '--label-5': JSON.stringify(t('farmer.colHarvest')),
                '--label-6': JSON.stringify(t('farmer.colStatus')),
                '--label-7': JSON.stringify(t('farmer.colActions')),
              }}
            >
              <caption id="farmer-products-caption" className="visually-hidden">
                {t('farmer.myFarmProduce')}
              </caption>
              <thead className="bg-earth-50 text-xs font-bold uppercase tracking-wider text-stone-600">
                <tr>
                  <th className="border-b border-earth-200 px-5 py-3.5">{t('farmer.colProduct')}</th>
                  <th className="border-b border-earth-200 px-4 py-3.5">{t('farmer.colCategory')}</th>
                  <th className="border-b border-earth-200 px-4 py-3.5">{t('farmer.colPrice')}</th>
                  <th className="border-b border-earth-200 px-4 py-3.5">{t('farmer.colStock')}</th>
                  <th className="border-b border-earth-200 px-4 py-3.5">{t('farmer.colHarvest')}</th>
                  <th className="border-b border-earth-200 px-4 py-3.5">{t('farmer.colStatus')}</th>
                  <th className="border-b border-earth-200 px-5 py-3.5 text-right">
                    {t('farmer.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {products.map((prod) => {
                  const isLowStock =
                    prod.availableStock > 0 && prod.availableStock <= 15;
                  const isOut = prod.availableStock === 0;
                  const prodName = localizeProduceName(prod.name);
                  const prodUnit = localizeUnit(prod.unit);
                  return (
                    <tr key={prod._id} className="hover:bg-earth-50/40">
                      <th scope="row" className="px-5 py-4 font-semibold text-stone-900">
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              prod.images?.[0] ||
                              getFallbackProductImage(prod.category)
                            }
                            alt=""
                            className="h-11 w-11 shrink-0 rounded-xl object-cover"
                          />
                          <div>
                            <p className="font-bold text-stone-900">{prodName}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-normal text-stone-500">
                              {prod.isOrganic && (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-farm-700">
                                  <Leaf className="h-3 w-3" aria-hidden="true" />
                                  {t('common.organic')}
                                </span>
                              )}
                              {prod.bulkDiscounts?.length > 0 && (
                                <span>
                                  {t('farmer.bulkTiersCount', {
                                    count: prod.bulkDiscounts.length,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </th>
                      <td className="px-4 py-4 text-stone-700">
                        {localizeCategory(prod.category)}
                      </td>
                      <td className="px-4 py-4 font-semibold text-stone-900">
                        {formatPrice(prod.pricePerUnit)} / {prodUnit}
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isOut
                              ? 'bg-red-100 text-red-800'
                              : isLowStock
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-farm-100 text-farm-800'
                          }`}
                        >
                          {isLowStock && (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {prod.availableStock} {prodUnit}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-stone-600">
                        {formatDate(prod.harvestDate)}
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            prod.isActive
                              ? 'bg-farm-50 text-farm-700'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {prod.isActive ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                          )}
                          {prod.isActive ? t('farmer.liveStatus') : t('farmer.pausedStatus')}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(prod)}
                            title={
                              prod.isActive
                                ? t('farmer.pauseListing')
                                : t('farmer.activateListing')
                            }
                            aria-label={
                              prod.isActive
                                ? `${t('farmer.pauseListing')} ${prodName}`
                                : `${t('farmer.activateListing')} ${prodName}`
                            }
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                          >
                            {prod.isActive ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(prod);
                              setIsModalOpen(true);
                            }}
                            aria-label={`${t('common.edit')} ${prodName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-farm-200 text-farm-700 hover:bg-farm-50"
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteConfirm(prod)}
                            aria-label={`${t('common.delete')} ${prodName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Create / Edit Native Modal */}
      <ProductFormModal
        isOpen={isModalOpen}
        initialProduct={editingProduct}
        onClose={() => {
          setIsModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
      />

      {/* Delete Confirmation Native Modal (autofocus on Cancel safe action) */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-product-title"
        onClose={closeDeleteConfirm}
        className="w-full max-w-md rounded-3xl border border-earth-200 bg-white p-6 shadow-2xl"
      >
        <h1
          id="delete-product-title"
          className="font-display text-lg font-bold text-stone-900"
        >
          {t('farmer.deleteModalTitle')}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {t('farmer.deleteModalBody', {
            name: localizeProduceName(deletingTarget?.name),
          })}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={deleteCancelRef}
            type="button"
            onClick={closeDeleteConfirm}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={confirmDelete}
            className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {isDeleting ? t('farmer.removing') : t('common.remove')}
          </button>
        </div>
      </dialog>
    </div>
  );
}
