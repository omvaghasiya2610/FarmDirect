import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  MapPin,
  Phone,
  Printer,
  QrCode,
  RotateCcw,
  Star,
  Tractor,
  XCircle,
} from 'lucide-react';
import api, { API_BASE_URL } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import {
  localizeFarmName,
  localizeOrderStatus,
  localizePaymentMethod,
  localizePaymentStatus,
  localizeProduceName,
  localizeTimeSlot,
  localizeUnit,
} from '../i18n/localizeDomain';
import RazorpayGatewayModal from '../components/payments/RazorpayGatewayModal';
import TraceabilityQrModal from '../components/common/TraceabilityQrModal';
import { formatDate, formatPrice } from '../utils/formatters';
import { downloadOrderInvoiceHtml } from '../utils/exporters';
import { getStableIdempotencyKey } from '../utils/idempotency';
import { computeBatchCode, formatFarmLocation } from '../utils/traceability';

const TIMELINE_STEPS = [
  'Placed',
  'Confirmed',
  'Packed',
  'Out for Delivery',
  'Delivered',
];

export default function OrderTracking() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const paymentQuery = searchParams.get('payment');
  const { user } = useAuth();
  const { mergeValidatedItems } = useCart();
  const navigate = useNavigate();
  const toast = useToast();
  const cancelDialogRef = useRef(null);
  const keepBtnRef = useRef(null);
  const paymentIdempotencyRef = useRef(null);

  const [order, setOrder] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [qrItem, setQrItem] = useState(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const [reviewDrafts, setReviewDrafts] = useState({});
  const [submittingReviewId, setSubmittingReviewId] = useState('');
  const [paymentSession, setPaymentSession] = useState(null);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [gatewayError, setGatewayError] = useState('');
  const [initiatingPayment, setInitiatingPayment] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, cfgRes] = await Promise.all([
        api.get(`/orders/${id}`),
        api.get('/payments/config').catch(() => null),
      ]);
      setOrder(ordRes.data.data.order);
      setReviews(ordRes.data.data.reviews || []);
      setNotifications(ordRes.data.data.notifications || []);
      if (cfgRes?.data?.data) setPaymentConfig(cfgRes.data.data);
    } catch (err) {
      toast.error(err.message || 'Could not load order details.');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  // Subscribe to Server-Sent Events (SSE) for real-time status & payment updates
  useEffect(() => {
    const token = localStorage.getItem('farmdirect_token');
    if (!id || !token || typeof EventSource === 'undefined') {
      return undefined;
    }

    const base = API_BASE_URL.replace(/\/$/, '');
    const streamUrl = `${base}/orders/${id}/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(streamUrl);

    const handleSnapshot = (event) => {
      setLiveConnected(true);
      try {
        const data = JSON.parse(event.data);
        setOrder((prev) =>
          prev
            ? {
                ...prev,
                status: data.status || prev.status,
                statusHistory: data.statusHistory || prev.statusHistory,
                payment: data.payment || prev.payment,
                totals: data.totals || prev.totals,
              }
            : prev
        );
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleOrderUpdate = (event) => {
      try {
        const data = JSON.parse(event.data);
        let statusChangedTo = '';
        setOrder((prev) => {
          if (!prev) return prev;
          if (data.status && data.status !== prev.status) {
            statusChangedTo = data.status;
          }
          return {
            ...prev,
            status: data.status || prev.status,
            statusHistory: data.statusHistory || prev.statusHistory,
            payment: data.payment || prev.payment,
            totals: data.totals || prev.totals,
          };
        });
        if (statusChangedTo) {
          toast.info(
            t('tracking.liveStatusToast', {
              status: localizeOrderStatus(statusChangedTo),
            })
          );
        }
        api
          .get(`/orders/${id}`)
          .then((res) => {
            setNotifications(res.data.data.notifications || []);
          })
          .catch(() => {});
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.addEventListener('snapshot', handleSnapshot);
    es.addEventListener('order_update', handleOrderUpdate);
    es.onerror = () => {
      setLiveConnected(false);
    };

    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [id, toast]);

  const openCancelDialog = () => {
    cancelDialogRef.current?.showModal();
    keepBtnRef.current?.focus();
  };

  const closeCancelDialog = () => {
    if (cancelDialogRef.current) {
      cancelDialogRef.current.returnValue = '';
      if (cancelDialogRef.current.open) cancelDialogRef.current.close();
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      await api.patch(`/orders/${id}/status`, {
        status: 'Cancelled',
        note: 'Cancelled by buyer',
      });
      toast.success(t('tracking.cancelledToast'));
      closeCancelDialog();
      await loadOrder();
    } catch (err) {
      toast.error(err.message || 'Could not cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  const handleReviewSubmit = async (e, productId) => {
    e.preventDefault();
    const draft = reviewDrafts[productId] || { rating: 5, comment: '' };
    setSubmittingReviewId(productId);
    try {
      await api.post(`/orders/${id}/reviews`, {
        productId,
        rating: Number(draft.rating) || 5,
        comment: draft.comment || '',
      });
      toast.success(t('tracking.reviewSubmittedToast'));
      await loadOrder();
    } catch (err) {
      toast.error(err.message || 'Could not submit review.');
    } finally {
      setSubmittingReviewId('');
    }
  };

  const handlePayNow = async (explicitDemo = false) => {
    setGatewayError('');
    setInitiatingPayment(true);
    try {
      const idempotencyKey = getStableIdempotencyKey(
        paymentIdempotencyRef,
        `${order._id}:${Boolean(explicitDemo)}`
      );
      const res = await api.post(
        '/payments/create-order',
        {
          orderIds: [order._id],
          useDemoSandbox: Boolean(explicitDemo),
        },
        {
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
        }
      );
      setPaymentSession(res.data.data);
    } catch (err) {
      const msg =
        err.message ||
        'Razorpay Test Gateway is currently unavailable. No silent simulator fallback was executed.';
      setGatewayError(msg);
      toast.error(msg);
    } finally {
      setInitiatingPayment(false);
    }
  };

  const handleReorder = async () => {
    if (!order) return;
    setReordering(true);
    try {
      const res = await api.post(`/orders/${order._id}/reorder`);
      const { cartItems = [], warnings = [] } = res.data.data;
      if (cartItems.length === 0) {
        toast.error(
          warnings[0] || 'None of the items in this order are currently in stock.'
        );
        return;
      }
      mergeValidatedItems(cartItems);
      if (warnings.length > 0) {
        toast.info(`Added ${cartItems.length} item(s). ${warnings[0]}`);
      } else {
        toast.success(`Added ${cartItems.length} item(s) to cart for reorder.`);
      }
      navigate('/cart');
    } catch (err) {
      toast.error(err.message || 'Could not reorder items.');
    } finally {
      setReordering(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-64 animate-pulse rounded-3xl bg-earth-200" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-stone-900">
          {t('tracking.notFound')}
        </h1>
        <Link
          to="/orders"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          {t('common.backToOrders')}
        </Link>
      </div>
    );
  }

  const currentStepIdx = TIMELINE_STEPS.indexOf(order.status);
  const isCancelled = order.status === 'Cancelled';
  const canBuyerCancel =
    user?._id === order.customerId?._id &&
    ['Placed', 'Confirmed'].includes(order.status);
  const reviewedProductIds = new Set(reviews.map((r) => r.productId?.toString()));
  const localeCode =
    i18n.language === 'gu' ? 'gu-IN' : i18n.language === 'hi' ? 'hi-IN' : 'en-IN';
  const displayFarm =
    localizeFarmName(order.farmerProfile?.farmName) || order.farmerId?.name;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={user?.role === 'farmer' ? '/farmer/orders' : '/orders'}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-farm-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('common.backToOrders')}
      </Link>

      {/* Dedicated Payment Success Confirmation or Payment Failed/Cancelled Banner */}
      {order.payment?.method === 'razorpay' && order.payment?.status === 'paid' && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-farm-300 bg-farm-50 p-5 text-sm text-farm-950"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-farm-600" aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display text-base font-extrabold text-farm-900">
                  {paymentQuery === 'success'
                    ? t('tracking.paymentSuccessTitle')
                    : t('tracking.paymentVerifiedTitle')}
                </p>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-900">
                  {t('common.testModeSim')}
                </span>
              </div>
              <p className="mt-1 text-xs text-farm-900">
                {t('tracking.verifiedBackendNote', {
                  amount: formatPrice(order.totals?.grandTotal),
                })}
                {order.payment?.razorpayPaymentId
                  ? ` • ${t('tracking.razorpayPaymentId')}: ${order.payment.razorpayPaymentId}`
                  : ''}
                {order.payment?.razorpayOrderId
                  ? ` • ${t('tracking.razorpayOrderId')}: ${order.payment.razorpayOrderId}`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}

      {order.payment?.method === 'razorpay' &&
        order.status !== 'Cancelled' &&
        ['failed', 'cancelled'].includes(order.payment?.status) && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-red-200 bg-red-50 p-5 text-sm text-red-950"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <p className="font-display text-base font-extrabold text-red-900">
                  {order.payment.status === 'cancelled'
                    ? t('tracking.paymentCancelledTitle')
                    : t('tracking.paymentFailedTitle')}
                </p>
                <p className="mt-0.5 text-xs text-red-800">
                  {order.payment?.failureReason || t('tracking.gatewaySimNote')}
                </p>
              </div>
            </div>
            {user?._id === order.customerId?._id && (
              <button
                type="button"
                disabled={initiatingPayment}
                onClick={() => handlePayNow(false)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-60"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>
                  {initiatingPayment
                    ? t('tracking.startingPayment')
                    : t('tracking.payNowTest')}
                </span>
              </button>
            )}
          </div>
        )}

      {/* Header & Step Progress */}
      <section className="mt-5 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-farm-700">
                {t('tracking.title')}
              </span>
              {liveConnected && (
                <span className="no-print inline-flex items-center gap-1.5 rounded-full bg-farm-100 px-2.5 py-0.5 text-[11px] font-bold text-farm-800">
                  <span
                    className="h-2 w-2 animate-pulse rounded-full bg-farm-600"
                    aria-hidden="true"
                  />
                  {t('tracking.liveActive')}
                </span>
              )}
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-stone-900">
              {order.orderNumber}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {t('tracking.placedFrom', { date: formatDate(order.createdAt) })}{' '}
              <span className="font-semibold text-stone-900">
                {displayFarm}
              </span>
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadOrderInvoiceHtml(order)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-earth-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-farm-300 hover:bg-earth-50"
            >
              <Download className="h-3.5 w-3.5 text-farm-700" aria-hidden="true" />
              {t('tracking.receiptBtn')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-earth-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-farm-300 hover:bg-earth-50"
            >
              <Printer className="h-3.5 w-3.5 text-farm-700" aria-hidden="true" />
              {t('tracking.printBtn')}
            </button>
            {['customer', 'restaurant'].includes(user?.role) &&
              user?._id === order.customerId?._id && (
                <button
                  type="button"
                  disabled={reordering}
                  onClick={handleReorder}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-farm-300 bg-farm-50 px-3.5 py-2 text-xs font-bold text-farm-800 hover:bg-farm-100 disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {reordering ? t('tracking.checking') : t('tracking.reorderBtn')}
                </button>
              )}
            {canBuyerCancel && (
              <button
                type="button"
                onClick={openCancelDialog}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                {t('tracking.cancelBtn')}
              </button>
            )}
            <span className="rounded-full bg-farm-100 px-4 py-1.5 text-xs font-extrabold text-farm-900">
              {localizeOrderStatus(order.status)}
            </span>
          </div>
        </div>

        {/* Visual Progress Stepper */}
        {isCancelled ? (
          <div className="mt-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
            <XCircle className="h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <span>{t('tracking.cancelledBanner')}</span>
          </div>
        ) : (
          <ol className="mt-8 grid gap-3 sm:grid-cols-5" aria-label={t('tracking.statusTimelineTitle')}>
            {TIMELINE_STEPS.map((step, index) => {
              const completed = index <= currentStepIdx;
              const isCurrent = index === currentStepIdx;
              return (
                <li
                  key={step}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex items-center gap-2.5 rounded-2xl border p-3 text-xs font-bold transition sm:flex-col sm:text-center ${
                    completed
                      ? 'border-farm-500 bg-farm-50 text-farm-900'
                      : 'border-stone-200 bg-stone-50 text-stone-400'
                  }`}
                >
                  <CheckCircle2
                    className={`h-5 w-5 shrink-0 ${
                      completed ? 'text-farm-600' : 'text-stone-300'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{localizeOrderStatus(step)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Items & Post-Delivery Reviews */}
        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('tracking.orderItemsTitle', { count: order.items.length })}
          </h2>

          <ul className="mt-4 divide-y divide-earth-100">
            {order.items.map((item) => {
              const alreadyReviewed = reviewedProductIds.has(item.productId?.toString());
              const draft = reviewDrafts[item.productId] || {
                rating: 5,
                comment: '',
              };
              const itemDisplayName = localizeProduceName(item.name);
              const itemDisplayUnit = localizeUnit(item.unit);

              return (
                <li key={item.productId} className="py-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Link
                        to={`/marketplace/${item.productId}`}
                        className="font-semibold text-stone-900 hover:text-farm-700"
                      >
                        {itemDisplayName}
                      </Link>
                      <p className="text-xs text-stone-500">
                        {item.quantity} {itemDisplayUnit} &times; {formatPrice(item.pricePerUnit)}
                        {item.discountPercent > 0 && ` (−${item.discountPercent}%)`}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-earth-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700">
                          {t('tracking.batchPrefix')}{' '}
                          {item.batchCode ||
                            computeBatchCode({
                              productId: item.productId,
                              farmerId: order.farmerId?._id || order.farmerId,
                              harvestDate: item.harvestDate || order.createdAt,
                            })}
                        </span>
                        {item.isOrganic && (
                          <span className="rounded-full bg-farm-100 px-2 py-0.5 text-[10px] font-bold text-farm-800">
                            {t('common.organic')}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setQrItem({
                              productId: item.productId,
                              productName: item.name,
                              farmerId: order.farmerId?._id || order.farmerId,
                              farmName:
                                order.farmerProfile?.farmName || order.farmerId?.name,
                              locationText: formatFarmLocation(order.farmerProfile),
                              harvestDate: item.harvestDate || order.createdAt,
                              isOrganic: Boolean(item.isOrganic),
                              batchCode: item.batchCode,
                              orderNumber: order.orderNumber,
                            })
                          }
                          className="no-print inline-flex items-center gap-1 rounded-lg border border-farm-200 bg-farm-50 px-2 py-0.5 text-[11px] font-bold text-farm-800 hover:bg-farm-100"
                        >
                          <QrCode className="h-3 w-3" aria-hidden="true" />
                          {t('tracking.harvestQrBtn')}
                        </button>
                      </div>
                    </div>
                    <span className="font-display font-bold text-stone-900">
                      {formatPrice(item.subtotal)}
                    </span>
                  </div>

                  {/* Rate & Review form once Delivered */}
                  {order.status === 'Delivered' &&
                    user?._id === order.customerId?._id &&
                    !alreadyReviewed && (
                      <form
                        onSubmit={(e) => handleReviewSubmit(e, item.productId)}
                        className="mt-3 rounded-2xl border border-farm-100 bg-farm-50/60 p-3.5"
                      >
                        <p className="text-xs font-bold text-farm-900">
                          {t('tracking.rateProduce')}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <select
                            aria-label={itemDisplayName}
                            value={draft.rating}
                            onChange={(e) =>
                              setReviewDrafts((prev) => ({
                                ...prev,
                                [item.productId]: { ...draft, rating: e.target.value },
                              }))
                            }
                            className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
                          >
                            <option value="5">{t('tracking.rating5')}</option>
                            <option value="4">{t('tracking.rating4')}</option>
                            <option value="3">{t('tracking.rating3')}</option>
                            <option value="2">{t('tracking.rating2')}</option>
                            <option value="1">{t('tracking.rating1')}</option>
                          </select>
                          <input
                            type="text"
                            value={draft.comment}
                            onChange={(e) =>
                              setReviewDrafts((prev) => ({
                                ...prev,
                                [item.productId]: { ...draft, comment: e.target.value },
                              }))
                            }
                            placeholder={t('tracking.ratePlaceholder')}
                            className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={submittingReviewId === item.productId}
                            className="rounded-xl bg-farm-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-farm-700"
                          >
                            {submittingReviewId === item.productId
                              ? t('common.saving')
                              : t('common.submit')}
                          </button>
                        </div>
                      </form>
                    )}

                  {alreadyReviewed && (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-farm-700">
                      <Star className="h-3.5 w-3.5 fill-harvest-400 text-harvest-500" aria-hidden="true" />
                      {t('tracking.reviewed')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          <dl className="mt-4 space-y-2 border-t border-earth-100 pt-4 text-sm">
            <div className="flex justify-between text-stone-600">
              <dt>{t('tracking.itemsTotal')}</dt>
              <dd>{formatPrice(order.totals?.itemsTotal)}</dd>
            </div>
            {order.totals?.discountTotal > 0 && (
              <div className="flex justify-between text-farm-700">
                <dt>{t('tracking.bulkDiscounts')}</dt>
                <dd>−{formatPrice(order.totals.discountTotal)}</dd>
              </div>
            )}
            <div className="flex justify-between text-stone-600">
              <dt>{t('tracking.deliveryFee')}</dt>
              <dd>
                {order.totals?.deliveryFee === 0
                  ? t('common.free')
                  : formatPrice(order.totals?.deliveryFee)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-earth-100 pt-2 font-extrabold text-stone-900">
              <dt>
                {order.paymentPlan?.mode === 'deposit'
                  ? t('tracking.depositTotalLabel', {
                      pct: order.paymentPlan.depositPercent || 25,
                    })
                  : t('tracking.grandTotal')}
              </dt>
              <dd className="font-display text-lg text-farm-800">
                {formatPrice(order.totals?.grandTotal)}
              </dd>
            </div>
            {order.paymentPlan?.remainingBalanceOnHarvest > 0 && (
              <>
                <div className="flex justify-between text-xs text-stone-500">
                  <dt>{t('tracking.totalContractLabel')}</dt>
                  <dd>{formatPrice(order.paymentPlan.totalContractValue)}</dd>
                </div>
                <div className="flex justify-between text-xs font-bold text-indigo-800">
                  <dt>{t('tracking.remainingBalanceLabel')}</dt>
                  <dd>{formatPrice(order.paymentPlan.remainingBalanceOnHarvest)}</dd>
                </div>
              </>
            )}
          </dl>
        </section>

        {/* Delivery Slot, Address & Status History */}
        <aside className="space-y-6 lg:col-span-5">
          <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-base font-bold text-stone-900">
              {t('tracking.deliveryContactTitle')}
            </h2>

            <div className="mt-4 space-y-3 text-sm text-stone-600">
              <div className="flex items-start gap-2.5">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-farm-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-stone-900">
                    {t('tracking.scheduledWindow')}
                  </p>
                  <p>
                    {formatDate(order.deliverySlot?.date)} •{' '}
                    {localizeTimeSlot(order.deliverySlot?.timeSlot)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-farm-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-stone-900">
                    {t('tracking.deliveryAddress')}
                  </p>
                  <p>
                    {order.deliveryAddress?.street}, {order.deliveryAddress?.city},{' '}
                    {order.deliveryAddress?.state} – {order.deliveryAddress?.pincode}
                  </p>
                  <p className="mt-0.5 text-xs">
                    {t('tracking.contactPhone', {
                      phone: order.deliveryAddress?.phone || t('common.na'),
                    })}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Tractor className="mt-0.5 h-4 w-4 shrink-0 text-farm-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-stone-900">
                    {displayFarm}
                  </p>
                  {order.farmerId?.phone && (
                    <p className="flex items-center gap-1 text-xs">
                      <Phone className="h-3 w-3" aria-hidden="true" />
                      {order.farmerId.phone}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-stone-900">
              <CreditCard className="h-4 w-4 text-farm-600" aria-hidden="true" />
              {t('tracking.paymentBreakdownTitle')}
            </h2>

            <dl className="mt-4 space-y-2 text-xs text-stone-600">
              <div className="flex justify-between">
                <dt>{t('tracking.paymentMethod')}</dt>
                <dd className="font-bold uppercase text-stone-900">
                  {localizePaymentMethod(order.payment?.method)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('tracking.paymentStatus')}</dt>
                <dd>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold uppercase ${
                      order.payment?.status === 'paid'
                        ? 'bg-farm-100 text-farm-800'
                        : order.payment?.status === 'failed'
                        ? 'bg-red-100 text-red-700'
                        : order.payment?.status === 'cancelled'
                        ? 'bg-stone-200 text-stone-700'
                        : order.payment?.status === 'refunded'
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {localizePaymentStatus(order.payment?.status)}
                  </span>
                </dd>
              </div>
              {order.payment?.method === 'razorpay' &&
                (order.payment?.gatewayMode === 'demo_sandbox' ||
                  order.payment?.gatewayMode === 'razorpay_test' ||
                  order.payment?.razorpayPaymentId?.startsWith('pay_demo_') ||
                  order.payment?.razorpayPaymentId?.startsWith('pay_seed_') ||
                  !order.payment?.gatewayMode) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <span className="font-bold">
                      {order.payment?.gatewayMode === 'razorpay_test'
                        ? t('tracking.gatewayBannerTest')
                        : t('tracking.gatewayBannerSandbox')}
                    </span>{' '}
                    — {t('tracking.gatewaySimNote')}
                  </div>
                )}
              {order.payment?.razorpayOrderId && (
                <div className="flex justify-between">
                  <dt>{t('tracking.razorpayOrderId')}</dt>
                  <dd className="font-mono text-[11px] text-stone-800">
                    {order.payment.razorpayOrderId}
                  </dd>
                </div>
              )}
              {order.payment?.razorpayPaymentId && (
                <div className="flex justify-between">
                  <dt>{t('tracking.transactionId')}</dt>
                  <dd className="font-mono text-[11px] text-stone-800">
                    {order.payment.razorpayPaymentId}
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-earth-100 pt-2">
                <dt>
                  {t('tracking.platformCommission', {
                    pct: order.totals?.platformCommissionPercent,
                  })}
                </dt>
                <dd>{formatPrice(order.totals?.platformCommissionAmount)}</dd>
              </div>
              <div className="flex justify-between font-bold text-farm-800">
                <dt>{t('tracking.farmerPayablePending')}</dt>
                <dd>{formatPrice(order.totals?.farmerPayoutAmount)}</dd>
              </div>
              <p className="text-[11px] text-stone-500">
                {t('tracking.settlementNote')}
              </p>
            </dl>

            {gatewayError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{gatewayError}</span>
              </div>
            )}

            {user?._id === order.customerId?._id &&
              order.status !== 'Cancelled' &&
              ['pending', 'failed', 'cancelled'].includes(order.payment?.status) && (
                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    disabled={initiatingPayment}
                    onClick={() => handlePayNow(false)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {initiatingPayment
                        ? t('tracking.contactingGateway')
                        : order.payment?.status === 'failed' ||
                          order.payment?.status === 'cancelled'
                        ? t('tracking.retryPayNowOfficial')
                        : t('tracking.payNowOfficial')}
                    </span>
                  </button>

                  {paymentConfig?.demoSandboxAvailable && (
                    <button
                      type="button"
                      disabled={initiatingPayment}
                      onClick={() => handlePayNow(true)}
                      className="inline-flex min-h-[36px] w-full items-center justify-center rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                    >
                      {t('tracking.explicitDemo')}
                    </button>
                  )}
                </div>
              )}
          </div>

          <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-base font-bold text-stone-900">
              {t('tracking.statusActivityLog')}
            </h2>
            <ul className="mt-4 space-y-3 text-xs">
              {[...(order.statusHistory || [])].reverse().map((entry, idx) => (
                <li
                  key={idx}
                  className="flex items-start justify-between gap-2 border-l-2 border-farm-500 pl-3"
                >
                  <div>
                    <p className="font-bold text-stone-900">
                      {localizeOrderStatus(entry.status)}
                    </p>
                    {entry.note && <p className="text-stone-600">{entry.note}</p>}
                  </div>
                  <span className="shrink-0 text-stone-400">
                    {new Date(entry.timestamp).toLocaleTimeString(localeCode, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {notifications.length > 0 && (
            <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-stone-900">
                  {t('tracking.whatsappHistoryTitle')}
                </h2>
                <Link
                  to="/notifications"
                  className="text-xs font-semibold text-farm-700 hover:underline"
                >
                  {t('tracking.viewAll')}
                </Link>
              </div>
              <ul className="mt-3 space-y-2 text-xs">
                {notifications.map((n) => (
                  <li
                    key={n._id}
                    className="rounded-xl border border-earth-100 bg-earth-50/70 p-3"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className="capitalize text-stone-800">
                        {n.eventType.replace(/_/g, ' ')}
                      </span>
                      {(() => {
                        const isSim =
                          n.status === 'sent' &&
                          (n.isSimulated ||
                            n.providerMessageId?.startsWith('SM_sandbox_') ||
                            n.providerMessageId?.startsWith('SM_seed_'));
                        return (
                          <span
                            className={
                              isSim
                                ? 'text-amber-700'
                                : n.status === 'sent'
                                ? 'text-farm-700'
                                : n.status === 'disabled'
                                ? 'text-stone-500'
                                : 'text-red-600'
                            }
                          >
                            {isSim
                              ? t('tracking.simulatedShort')
                              : n.status === 'sent'
                              ? t('notifications.sent').toUpperCase()
                              : n.status === 'disabled'
                              ? t('notifications.disabled').toUpperCase()
                              : t('notifications.failed').toUpperCase()}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="mt-1 line-clamp-2 text-stone-600">
                      {n.messageBody}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Cancel Order Confirmation Native Dialog */}
      <dialog
        ref={cancelDialogRef}
        aria-labelledby="cancel-order-title"
        onClose={closeCancelDialog}
        className="w-full max-w-md rounded-3xl border border-earth-200 bg-white p-6 shadow-2xl"
      >
        <h1
          id="cancel-order-title"
          className="font-display text-lg font-bold text-stone-900"
        >
          {t('tracking.cancelModalTitle')}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {t('tracking.cancelModalBody', { orderNumber: order.orderNumber })}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={keepBtnRef}
            type="button"
            onClick={closeCancelDialog}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700"
          >
            {t('tracking.keepOrder')}
          </button>
          <button
            type="button"
            disabled={cancelling}
            onClick={handleConfirmCancel}
            className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {cancelling ? t('tracking.cancelling') : t('tracking.confirmCancel')}
          </button>
        </div>
      </dialog>

      <RazorpayGatewayModal
        session={paymentSession}
        user={user}
        onSuccess={() => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          toast.success('Payment verified successfully!');
          loadOrder();
        }}
        onFailure={(msg, outcome) => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          if (outcome === 'cancelled') {
            toast.info(msg || 'Checkout cancelled.');
          } else {
            toast.error(msg || 'Payment failed.');
          }
          loadOrder();
        }}
        onClose={() => {
          paymentIdempotencyRef.current = null;
          setPaymentSession(null);
          toast.info('Payment checkout cancelled before completion.');
          loadOrder();
        }}
      />

      <TraceabilityQrModal item={qrItem} onClose={() => setQrItem(null)} />
    </div>
  );
}
