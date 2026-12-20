import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Package,
  RotateCcw,
  Tractor,
} from 'lucide-react';
import api from '../services/api';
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
import { formatDate, formatPrice } from '../utils/formatters';

const STATUS_BADGE = {
  Placed: 'bg-blue-50 text-blue-800 border-blue-200',
  Confirmed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Packed: 'bg-amber-50 text-amber-800 border-amber-200',
  'Out for Delivery': 'bg-harvest-100 text-harvest-600 border-amber-300',
  Delivered: 'bg-farm-100 text-farm-800 border-farm-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

const PAYMENT_BADGE = {
  paid: 'bg-farm-100 text-farm-800',
  failed: 'bg-red-100 text-red-700',
  cancelled: 'bg-stone-200 text-stone-700',
  refunded: 'bg-purple-100 text-purple-800',
  pending: 'bg-amber-100 text-amber-900',
};

const FILTER_STATUSES = [
  '',
  'Placed',
  'Confirmed',
  'Packed',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

export default function MyOrders() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mergeValidatedItems } = useCart();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const paymentOutcome = searchParams.get('payment');
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [orderTypeFilter, setOrderTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [reorderingId, setReorderingId] = useState('');

  const handleReorder = async (orderId) => {
    setReorderingId(orderId);
    try {
      const res = await api.post(`/orders/${orderId}/reorder`);
      const { cartItems = [], warnings = [] } = res.data.data;
      if (cartItems.length === 0) {
        toast.error(
          warnings[0] ||
            'None of the produce items from this order are currently available.'
        );
        return;
      }
      mergeValidatedItems(cartItems);
      if (warnings.length > 0) {
        toast.info(
          `Added ${cartItems.length} item(s) to cart. ${warnings[0]}`
        );
      } else {
        toast.success(`Added ${cartItems.length} item(s) to your cart for reorder.`);
      }
      navigate('/cart');
    } catch (err) {
      toast.error(err.message || 'Could not reorder items from this order.');
    } finally {
      setReorderingId('');
    }
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (orderTypeFilter) params.orderType = orderTypeFilter;
      const res = await api.get('/orders/my', { params });
      setOrders(res.data.data.orders || []);
    } catch (err) {
      toast.error(err.message || 'Could not load your orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, orderTypeFilter, toast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
            {t('orders.myTitle')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {t('orders.mySubtitle')}
          </p>
        </div>

        <Link
          to="/marketplace"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-farm-600 px-4 py-2 text-sm font-bold text-white hover:bg-farm-700"
        >
          {t('orders.orderMore')}
        </Link>
      </div>

      {paymentOutcome === 'success' && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-2xl border border-farm-300 bg-farm-50 p-4 text-sm text-farm-900"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-farm-600" aria-hidden="true" />
          <div>
            <p className="font-bold">
              {t('orders.paymentSuccessTitle')}
            </p>
            <p className="mt-0.5 text-xs text-farm-800">
              {t('orders.paymentSuccessSub')}
            </p>
          </div>
        </div>
      )}

      {(paymentOutcome === 'failed' || paymentOutcome === 'cancelled') && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-bold">
              {paymentOutcome === 'cancelled'
                ? t('orders.paymentCancelledTitle')
                : t('orders.paymentFailedTitle')}
            </p>
            <p className="mt-0.5 text-xs text-red-800">
              {t('orders.paymentRetryHint')}
            </p>
          </div>
        </div>
      )}

      {/* View Switcher & Status Filter Tabs */}
      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-earth-200 pb-3" role="group" aria-label="Order view mode">
        <button
          type="button"
          onClick={() => setOrderTypeFilter('')}
          aria-pressed={orderTypeFilter === ''}
          className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-bold transition ${
            orderTypeFilter === ''
              ? 'bg-farm-600 text-white shadow-sm'
              : 'border border-earth-200 bg-white text-stone-700 hover:bg-earth-50'
          }`}
        >
          {t('orders.allOrders')}
        </button>
        <button
          type="button"
          onClick={() => setOrderTypeFilter('pre_harvest')}
          aria-pressed={orderTypeFilter === 'pre_harvest'}
          className={`min-h-[38px] rounded-xl border px-4 py-1.5 text-xs font-bold transition ${
            orderTypeFilter === 'pre_harvest'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
              : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
          }`}
        >
          {t('orders.cropReservations')}
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter orders by status">
        {FILTER_STATUSES.map((st) => (
          <button
            key={st || 'all'}
            type="button"
            onClick={() => setStatusFilter(st)}
            aria-pressed={statusFilter === st}
            className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === st
                ? 'bg-farm-600 text-white shadow-sm'
                : 'bg-white border border-earth-200 text-stone-700 hover:bg-earth-100'
            }`}
          >
            {st ? localizeOrderStatus(st) : t('orders.allOrders')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-3xl border border-earth-200 bg-white"
            />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
          <Package className="mx-auto h-12 w-12 text-farm-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-bold text-stone-900">
            {t('orders.emptyTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-stone-600">
            {statusFilter
              ? t('orders.emptyFiltered', { status: localizeOrderStatus(statusFilter) })
              : t('orders.emptyAll')}
          </p>
          <Link
            to="/marketplace"
            className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            {t('orders.browseProduce')}
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((order) => (
            <article
              key={order._id}
              className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm transition hover:border-farm-300"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-earth-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-base font-extrabold text-stone-900">
                      {order.orderNumber}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        STATUS_BADGE[order.status] || 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {localizeOrderStatus(order.status)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                        PAYMENT_BADGE[order.payment?.status] ||
                        'bg-earth-100 text-earth-800'
                      }`}
                    >
                      {localizePaymentMethod(order.payment?.method)} &bull;{' '}
                      {localizePaymentStatus(order.payment?.status)}
                    </span>
                    {order.isPreHarvestReservation && (
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-indigo-900">
                        {t('orders.cropReservationBadge')}
                      </span>
                    )}
                    {order.payment?.method === 'razorpay' && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-900">
                        {t('common.testMode')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-500">
                    <Tractor className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                    <span>
                      {localizeFarmName(order.farmerProfile?.farmName) ||
                        order.farmerId?.name}{' '}
                      • {t('orders.placedOn', { date: formatDate(order.createdAt) })}
                    </span>
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-display text-xl font-extrabold text-farm-800">
                    {formatPrice(order.totals?.grandTotal)}
                  </p>
                  {order.paymentPlan?.remainingBalanceOnHarvest > 0 && (
                    <p className="text-[11px] font-bold text-indigo-800">
                      {t('orders.balanceOnHarvest', {
                        amount: formatPrice(order.paymentPlan.remainingBalanceOnHarvest),
                      })}
                    </p>
                  )}
                  <p className="flex items-center justify-end gap-1 text-xs text-stone-600">
                    <CalendarClock className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                    {formatDate(order.deliverySlot?.date)} •{' '}
                    {localizeTimeSlot(order.deliverySlot?.timeSlot)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <ul className="flex flex-wrap gap-2 text-xs text-stone-700">
                  {order.items.map((item, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl bg-earth-50 px-3 py-1.5 font-medium"
                    >
                      {localizeProduceName(item.name)} ({item.quantity}{' '}
                      {localizeUnit(item.unit)})
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2">
                  {order.status !== 'Cancelled' &&
                    order.payment?.method === 'razorpay' &&
                    ['pending', 'failed', 'cancelled'].includes(
                      order.payment?.status
                    ) && (
                      <Link
                        to={`/orders/${order._id}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-farm-700"
                      >
                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('orders.payNow')}</span>
                      </Link>
                    )}

                  <button
                    type="button"
                    disabled={reorderingId === order._id}
                    onClick={() => handleReorder(order._id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-earth-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-farm-300 hover:bg-earth-50 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-farm-700" aria-hidden="true" />
                    <span>
                      {reorderingId === order._id
                        ? t('orders.checking')
                        : t('orders.reorder')}
                    </span>
                  </button>

                  <Link
                    to={`/orders/${order._id}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-50 px-4 py-2 text-xs font-bold text-farm-800 hover:bg-farm-600 hover:text-white"
                  >
                    <span>{t('orders.trackOrder')}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
