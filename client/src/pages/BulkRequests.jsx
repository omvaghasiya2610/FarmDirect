import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  Percent,
  Repeat,
  Send,
  Store,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getApplicableBulkDiscount } from '../context/CartContext';
import {
  localizeBulkStatus,
  localizeFarmName,
  localizeProduceName,
  localizeRecurring,
  localizeTimeSlot,
  localizeUnit,
} from '../i18n/localizeDomain';
import RazorpayGatewayModal from '../components/payments/RazorpayGatewayModal';
import { formatDate, formatPrice } from '../utils/formatters';
import { getStableIdempotencyKey } from '../utils/idempotency';

const STATUS_BADGES = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  countered: 'bg-blue-50 text-blue-800 border-blue-200',
  accepted: 'bg-farm-100 text-farm-800 border-farm-200',
  converted_to_order: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-stone-100 text-stone-600 border-stone-200',
};

const TIME_SLOT_VALUES = [
  '07:00 AM - 10:00 AM',
  '11:00 AM - 02:00 PM',
  '04:00 PM - 07:00 PM',
  '07:00 PM - 09:30 PM',
];

const getOffsetDate = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

export default function BulkRequests() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [products, setProducts] = useState([]);
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState(
    () => searchParams.get('productId') || ''
  );
  const [quantity, setQuantity] = useState('50');
  const [proposedPrice, setProposedPrice] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(getOffsetDate(3));
  const [timeSlot, setTimeSlot] = useState('07:00 AM - 10:00 AM');
  const [recurring, setRecurring] = useState('none');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [actingId, setActingId] = useState('');
  const [paymentSession, setPaymentSession] = useState(null);
  const [convertedOrderId, setConvertedOrderId] = useState('');
  const convertIdempotencyRef = useRef(null);
  const paymentIdempotencyRef = useRef(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, reqRes] = await Promise.all([
        api.get('/products', { params: { limit: 50, inStock: 'true' } }),
        api.get('/bulk-requests/my', {
          params: statusFilter ? { status: statusFilter } : {},
        }),
      ]);
      const prodList = prodRes.data.data.products || [];
      setProducts(prodList);
      setRequests(reqRes.data.data.bulkRequests || []);

      if (!selectedProductId && prodList.length > 0) {
        setSelectedProductId(prodList[0]._id);
      }
    } catch (err) {
      toast.error(err.message || 'Could not load bulk requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedProductId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedProduct = products.find((p) => p._id === selectedProductId);

  // Suggest tiered price when product or quantity changes
  useEffect(() => {
    if (!selectedProduct) return;
    const qty = Number(quantity) || 1;
    const tierDiscount = getApplicableBulkDiscount(
      selectedProduct.bulkDiscounts,
      qty
    );
    const suggested =
      Math.round(
        selectedProduct.pricePerUnit * (1 - tierDiscount / 100) * 100
      ) / 100;
    setProposedPrice(String(suggested));
  }, [selectedProduct, quantity]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProductId) {
      toast.error('Please select a produce item.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/bulk-requests', {
        productId: selectedProductId,
        quantity: Number(quantity),
        proposedPricePerUnit: Number(proposedPrice),
        requiredDeliveryDate: deliveryDate,
        deliveryTimeSlot: timeSlot,
        recurring,
        notes: notes.trim(),
      });
      toast.success(t('bulk.bulkSentToast'));
      setNotes('');
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not submit bulk request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBuyerAction = async (id, action) => {
    setActingId(id);
    try {
      const res = await api.patch(`/bulk-requests/${id}/buyer-action`, {
        action,
      });
      toast.success(res.data.message);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not update request.');
    } finally {
      setActingId('');
    }
  };

  const handleConvertToOrder = async (id, paymentMethod = 'cod') => {
    setActingId(id);
    try {
      const convertKey = getStableIdempotencyKey(
        convertIdempotencyRef,
        `${id}:${paymentMethod}`
      );
      const res = await api.post(
        `/bulk-requests/${id}/convert`,
        {
          paymentMethod,
        },
        {
          headers: {
            'Idempotency-Key': convertKey,
          },
        }
      );
      const order = res.data.data.order;
      convertIdempotencyRef.current = null;

      if (paymentMethod === 'razorpay') {
        setConvertedOrderId(order._id);
        const payKey = getStableIdempotencyKey(
          paymentIdempotencyRef,
          `${order._id}:false`
        );
        const payRes = await api.post(
          '/payments/create-order',
          {
            orderIds: [order._id],
          },
          {
            headers: {
              'Idempotency-Key': payKey,
            },
          }
        );
        setPaymentSession(payRes.data.data);
        return;
      }

      toast.success(t('bulk.bulkOrderPlacedToast', { number: order.orderNumber }));
      navigate(`/orders/${order._id}`);
    } catch (err) {
      toast.error(err.message || 'Could not convert bulk quote to order.');
    } finally {
      setActingId('');
    }
  };

  const applicableDiscount = selectedProduct
    ? getApplicableBulkDiscount(
        selectedProduct.bulkDiscounts,
        Number(quantity) || 1
      )
    : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-harvest-100 px-3 py-1 text-xs font-bold text-harvest-600">
          <Store className="h-3.5 w-3.5" aria-hidden="true" />
          {t('bulk.pill')}
        </span>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
          {t('bulk.title')}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {t('bulk.subtitle')}
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Bulk Request Form */}
        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('bulk.formTitle')}
          </h2>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="bulk-product"
                className="mb-1 block text-sm font-semibold text-stone-800"
              >
                {t('bulk.selectProduce')} <span className="text-red-600">*</span>
              </label>
              <select
                id="bulk-product"
                required
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {products.length === 0 && (
                  <option value="">{t('bulk.noProduce')}</option>
                )}
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {localizeProduceName(p.name)} (
                    {localizeFarmName(p.farmerProfileId?.farmName)}) —{' '}
                    {formatPrice(p.pricePerUnit)}/{localizeUnit(p.unit)} ({p.availableStock}{' '}
                    {localizeUnit(p.unit)})
                  </option>
                ))}
              </select>
            </div>

            {selectedProduct?.bulkDiscounts?.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-harvest-50/70 p-3 text-xs">
                <p className="flex items-center gap-1 font-bold text-stone-900">
                  <Percent className="h-3.5 w-3.5 text-harvest-600" aria-hidden="true" />
                  {t('bulk.farmerTiersTitle')}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedProduct.bulkDiscounts.map((tier) => (
                    <span
                      key={tier.minQty}
                      className="rounded-lg bg-white px-2.5 py-1 font-semibold text-farm-800 shadow-sm"
                    >
                      {tier.minQty}+ {localizeUnit(selectedProduct.unit)} &rarr; −{tier.discountPercent}%
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bulk-qty"
                  className="mb-1 block text-sm font-semibold text-stone-800"
                >
                  {t('bulk.quantityLabel', {
                    unit: localizeUnit(selectedProduct?.unit || 'kg'),
                  })}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="bulk-qty"
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2"
                />
              </div>

              <div>
                <label
                  htmlFor="bulk-price"
                  className="mb-1 block text-sm font-semibold text-stone-800"
                >
                  {t('bulk.offerPriceLabel', {
                    unit: localizeUnit(selectedProduct?.unit || 'kg'),
                  })}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="bulk-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={proposedPrice}
                  onChange={(e) => setProposedPrice(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2"
                />
              </div>
            </div>

            {selectedProduct && (
              <div className="rounded-xl bg-farm-50 px-3.5 py-2.5 text-xs text-farm-900">
                {t('bulk.standardPriceInfo', {
                  price: formatPrice(selectedProduct.pricePerUnit),
                  unit: localizeUnit(selectedProduct.unit),
                })}
                {applicableDiscount > 0 && (
                  <span className="ml-1 font-bold">
                    {t('bulk.tierAppliesInfo', { pct: applicableDiscount })}
                  </span>
                )}
                <p className="mt-0.5 font-bold">
                  {t('bulk.estimatedTotal', {
                    amount: formatPrice((Number(quantity) || 0) * (Number(proposedPrice) || 0)),
                  })}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bulk-date"
                  className="mb-1 block text-sm font-semibold text-stone-800"
                >
                  {t('bulk.requiredDate')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="bulk-date"
                  type="date"
                  min={getOffsetDate(0)}
                  required
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="bulk-slot"
                  className="mb-1 block text-sm font-semibold text-stone-800"
                >
                  {t('bulk.timeSlot')}
                </label>
                <select
                  id="bulk-slot"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                >
                  {TIME_SLOT_VALUES.map((slotVal) => (
                    <option key={slotVal} value={slotVal}>
                      {localizeTimeSlot(slotVal)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <fieldset>
              <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-stone-800">
                <Repeat className="h-4 w-4 text-farm-600" aria-hidden="true" />
                {t('bulk.recurringLabel')}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {['none', 'weekly', 'monthly'].map((val) => (
                  <label
                    key={val}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                      recurring === val
                        ? 'border-farm-600 bg-farm-50 text-farm-900'
                        : 'border-stone-200 bg-white text-stone-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="recurring"
                      value={val}
                      checked={recurring === val}
                      onChange={(e) => setRecurring(e.target.value)}
                      className="accent-farm-600"
                    />
                    <span>{localizeRecurring(val)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label
                htmlFor="bulk-notes"
                className="mb-1 block text-sm font-semibold text-stone-800"
              >
                {t('bulk.qualityNotes')}
              </label>
              <textarea
                id="bulk-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
                placeholder={t('bulk.qualityNotesPlaceholder')}
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedProductId}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? t('bulk.sendingQuote') : t('bulk.submitBtn')}</span>
            </button>
          </form>
        </section>

        {/* Sent Bulk Requests & Negotiations */}
        <section className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-stone-900">
              {t('bulk.myRequestsTitle', { count: requests.length })}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {['', 'pending', 'countered', 'accepted', 'converted_to_order'].map(
                (st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      statusFilter === st
                        ? 'bg-farm-600 text-white'
                        : 'border border-earth-200 bg-white text-stone-600'
                    }`}
                  >
                    {st ? localizeBulkStatus(st) : t('common.all')}
                  </button>
                )
              )}
            </div>
          </div>

          {loading ? (
            <div className="mt-4 space-y-3">
              {[...Array(2)].map((_, i) => (
                <div
                  key={i}
                  className="h-40 animate-pulse rounded-3xl border border-earth-200 bg-white"
                />
              ))}
            </div>
          ) : requests.length === 0 ? (
            <div className="mt-4 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
              <Store className="mx-auto h-10 w-10 text-farm-500" aria-hidden="true" />
              <p className="mt-3 font-display text-lg font-bold text-stone-900">
                {t('bulk.noRequestsTitle')}
              </p>
              <p className="mt-1 text-sm text-stone-600">
                {t('bulk.noRequestsSub')}
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {requests.map((reqItem) => {
                const activeUnitPrice =
                  reqItem.agreedPricePerUnit ||
                  reqItem.counterPricePerUnit ||
                  reqItem.proposedPricePerUnit;
                const reqUnit = localizeUnit(reqItem.unit);

                return (
                  <article
                    key={reqItem._id}
                    className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-earth-100 pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-bold text-stone-900">
                            {localizeProduceName(reqItem.productId?.name)}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              STATUS_BADGES[reqItem.status] || ''
                            }`}
                          >
                            {localizeBulkStatus(reqItem.status)}
                          </span>
                          {reqItem.recurring !== 'none' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-harvest-100 px-2.5 py-0.5 text-xs font-bold text-harvest-600">
                              <Repeat className="h-3 w-3" aria-hidden="true" />
                              {localizeRecurring(reqItem.recurring)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-stone-600">
                          {t('bulk.farmPrefix')}{' '}
                          <span className="font-semibold text-stone-900">
                            {localizeFarmName(reqItem.farmerProfile?.farmName) ||
                              reqItem.farmerId?.name}
                          </span>{' '}
                          • {t('bulk.requestedPrefix')} {reqItem.quantity} {reqUnit}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-display text-xl font-extrabold text-farm-800">
                          {formatPrice(activeUnitPrice * reqItem.quantity)}
                        </p>
                        <p className="text-xs text-stone-500">
                          @ {formatPrice(activeUnitPrice)}/{reqUnit}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                        {t('bulk.deliveryPrefix')} {formatDate(reqItem.requiredDeliveryDate)} (
                        {localizeTimeSlot(reqItem.deliveryTimeSlot)})
                      </span>
                      <span>
                        {t('bulk.initialOffer')}{' '}
                        <strong>{formatPrice(reqItem.proposedPricePerUnit)}</strong>/
                        {reqUnit}
                      </span>
                    </div>

                    {reqItem.farmerNotes && (
                      <p className="mt-2.5 rounded-xl bg-earth-50 p-3 text-xs text-stone-700">
                        <strong>{t('bulk.farmerNotePrefix')}</strong> {reqItem.farmerNotes}
                      </p>
                    )}

                    {/* Counter-Offer Negotiation Actions */}
                    {reqItem.status === 'countered' && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
                        <p className="text-xs font-bold text-blue-900">
                          {t('bulk.counterOfferBanner')}{' '}
                          {formatPrice(reqItem.counterPricePerUnit)}/{reqUnit}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={actingId === reqItem._id}
                            onClick={() =>
                              handleBuyerAction(reqItem._id, 'accept_counter')
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-farm-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-farm-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('bulk.acceptCounter')}
                          </button>
                          <button
                            type="button"
                            disabled={actingId === reqItem._id}
                            onClick={() =>
                              handleBuyerAction(reqItem._id, 'cancel')
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('bulk.decline')}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Convert Accepted Quote to Official Order */}
                    {reqItem.status === 'accepted' && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-farm-200 bg-farm-50/80 p-3.5">
                        <p className="text-xs font-bold text-farm-900">
                          {t('bulk.acceptedConvertBanner', {
                            price: formatPrice(reqItem.agreedPricePerUnit),
                            unit: reqUnit,
                          })}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={actingId === reqItem._id}
                            onClick={() => handleConvertToOrder(reqItem._id, 'cod')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-farm-600 bg-white px-3.5 py-1.5 text-xs font-bold text-farm-800 hover:bg-farm-50"
                          >
                            {t('bulk.orderCod')}
                          </button>
                          <button
                            type="button"
                            disabled={actingId === reqItem._id}
                            onClick={() =>
                              handleConvertToOrder(reqItem._id, 'razorpay')
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-farm-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-farm-700"
                          >
                            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('bulk.payRazorpay')}
                          </button>
                        </div>
                      </div>
                    )}

                    {reqItem.status === 'converted_to_order' &&
                      reqItem.orderId && (
                        <div className="mt-4 flex justify-end">
                          <Link
                            to={`/orders/${
                              typeof reqItem.orderId === 'object'
                                ? reqItem.orderId._id
                                : reqItem.orderId
                            }`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-farm-700 hover:underline"
                          >
                            <span>
                              {t('bulk.viewOrder', {
                                number:
                                  typeof reqItem.orderId === 'object'
                                    ? reqItem.orderId.orderNumber
                                    : '',
                              })}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <RazorpayGatewayModal
        session={paymentSession}
        user={user}
        onSuccess={() => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          toast.success(t('bulk.bulkPaymentVerifiedToast'));
          navigate(`/orders/${convertedOrderId}`);
        }}
        onFailure={(msg) => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          toast.error(msg || 'Payment incomplete. Retry from Orders.');
          navigate(`/orders/${convertedOrderId}`);
        }}
        onClose={() => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          navigate(`/orders/${convertedOrderId}`);
        }}
      />
    </div>
  );
}
