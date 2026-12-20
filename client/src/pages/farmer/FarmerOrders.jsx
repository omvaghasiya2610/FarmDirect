import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  CheckCircle2,
  MapPin,
  Phone,
  Truck,
  XCircle,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  localizeOrderStatus,
  localizePaymentMethod,
  localizePaymentStatus,
  localizeProduceName,
  localizeTimeSlot,
  localizeUnit,
} from '../../i18n/localizeDomain';
import { formatDate, formatPrice } from '../../utils/formatters';

const NEXT_ACTION = {
  Placed: { next: 'Confirmed', labelKey: 'farmerOrders.confirmOrderBtn' },
  Confirmed: { next: 'Packed', labelKey: 'farmerOrders.markPackedBtn' },
  Packed: { next: 'Out for Delivery', labelKey: 'farmerOrders.outForDeliveryBtn' },
  'Out for Delivery': { next: 'Delivered', labelKey: 'farmerOrders.markDeliveredBtn' },
};

const STATUS_BADGE = {
  Placed: 'bg-blue-50 text-blue-800 border-blue-200',
  Confirmed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Packed: 'bg-amber-50 text-amber-800 border-amber-200',
  'Out for Delivery': 'bg-harvest-100 text-harvest-600 border-amber-300',
  Delivered: 'bg-farm-100 text-farm-800 border-farm-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export default function FarmerOrders() {
  const { t } = useTranslation();
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [scheduleSummary, setScheduleSummary] = useState({});
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (dateFilter) params.date = dateFilter;

      const res = await api.get('/orders/farmer', { params });
      setOrders(res.data.data.orders || []);
      setScheduleSummary(res.data.data.scheduleSummary || {});
    } catch (err) {
      toast.error(err.message || 'Could not load scheduled orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFilter, toast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusUpdate = async (orderId, nextStatus) => {
    setUpdatingId(orderId);
    try {
      await api.patch(`/orders/${orderId}/status`, { status: nextStatus });
      toast.success(`Order updated to "${nextStatus}".`);
      await loadOrders();
    } catch (err) {
      toast.error(err.message || 'Could not update order status.');
    } finally {
      setUpdatingId('');
    }
  };

  const handleRefund = async (orderId) => {
    setUpdatingId(orderId);
    try {
      await api.post('/payments/refund', { orderId });
      toast.success('Payment refunded to buyer.');
      await loadOrders();
    } catch (err) {
      toast.error(err.message || 'Could not process refund.');
    } finally {
      setUpdatingId('');
    }
  };

  const scheduledDates = Object.keys(scheduleSummary).sort();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
          {t('farmerOrders.title')}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {t('farmerOrders.subtitle')}
        </p>
      </div>

      {/* Scheduled Delivery Calendar Strip */}
      <section className="mt-6 rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Calendar className="h-4 w-4 text-farm-600" aria-hidden="true" />
            {t('farmerOrders.scheduleTitle')}
          </h2>
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs font-semibold text-farm-700 hover:underline"
            >
              {t('farmerOrders.showAllDates')}
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDateFilter('')}
            className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              dateFilter === ''
                ? 'border-farm-600 bg-farm-600 text-white'
                : 'border-stone-200 bg-earth-50 text-stone-700 hover:border-farm-300'
            }`}
          >
            {t('farmerOrders.allDates')}
          </button>
          {scheduledDates.map((dateStr) => (
            <button
              key={dateStr}
              type="button"
              onClick={() => setDateFilter(dateStr)}
              className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                dateFilter === dateStr
                  ? 'border-farm-600 bg-farm-600 text-white'
                  : 'border-farm-200 bg-farm-50 text-farm-900 hover:bg-farm-100'
              }`}
            >
              {formatDate(dateStr)} ({scheduleSummary[dateStr]})
            </button>
          ))}
        </div>

        {/* Status Pills */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-earth-100 pt-4">
          {[
            '',
            'Placed',
            'Confirmed',
            'Packed',
            'Out for Delivery',
            'Delivered',
            'Cancelled',
          ].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                statusFilter === st
                  ? 'bg-stone-900 text-white'
                  : 'bg-earth-100 text-stone-700 hover:bg-earth-200'
              }`}
            >
              {st ? localizeOrderStatus(st) : t('farmerOrders.allStatuses')}
            </button>
          ))}
        </div>
      </section>

      {/* Orders List */}
      {loading ? (
        <div className="mt-6 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="h-40 animate-pulse rounded-3xl border border-earth-200 bg-white"
            />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
          <Truck className="mx-auto h-12 w-12 text-farm-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-bold text-stone-900">
            {t('farmerOrders.emptyTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-stone-600">
            {t('farmerOrders.emptySub')}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((order) => {
            const action = NEXT_ACTION[order.status];
            const canCancel = ['Placed', 'Confirmed', 'Packed'].includes(order.status);

            return (
              <article
                key={order._id}
                className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-earth-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/orders/${order._id}`}
                        className="font-display text-lg font-extrabold text-stone-900 hover:text-farm-700"
                      >
                        {order.orderNumber}
                      </Link>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          STATUS_BADGE[order.status] || ''
                        }`}
                      >
                        {localizeOrderStatus(order.status)}
                      </span>
                      <span className="rounded-full bg-earth-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-earth-800">
                        {localizePaymentMethod(order.payment?.method)} &bull;{' '}
                        {localizePaymentStatus(order.payment?.status)}
                      </span>
                      {order.payment?.method === 'razorpay' && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-900">
                          {t('common.testMode')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-medium text-stone-800">
                      {t('farmerOrders.buyerPrefix')}{' '}
                      {order.customerId?.businessName || order.customerId?.name}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-4 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                        {order.deliveryAddress?.phone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                        {order.deliveryAddress?.street}, {order.deliveryAddress?.city}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-xs font-medium text-stone-500">
                      {t('farmerOrders.deliveryPrefix')} {formatDate(order.deliverySlot?.date)} (
                      {localizeTimeSlot(order.deliverySlot?.timeSlot)})
                    </p>
                    <p className="mt-1 font-display text-xl font-extrabold text-farm-800">
                      {t('farmerOrders.recordedPayable', {
                        amount: formatPrice(order.totals?.farmerPayoutAmount),
                      })}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {t('farmerOrders.orderFeeNote', {
                        orderAmt: formatPrice(order.totals?.grandTotal),
                        pct: order.totals?.platformCommissionPercent ?? 5,
                        feeAmt: formatPrice(order.totals?.platformCommissionAmount || 0),
                      })}
                    </p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                      {t('farmerOrders.pendingTransferNote')}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <ul className="flex flex-wrap gap-2 text-xs">
                    {order.items.map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl bg-earth-50 px-3 py-1.5 font-semibold text-stone-800"
                      >
                        {localizeProduceName(item.name)}: {item.quantity}{' '}
                        {localizeUnit(item.unit)} ({formatPrice(item.subtotal)})
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center gap-2">
                    {action && (
                      <button
                        type="button"
                        disabled={updatingId === order._id}
                        onClick={() => handleStatusUpdate(order._id, action.next)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t(action.labelKey)}</span>
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={updatingId === order._id}
                        onClick={() => handleStatusUpdate(order._id, 'Cancelled')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>{t('common.cancel')}</span>
                      </button>
                    )}

                    {order.status === 'Cancelled' &&
                      order.payment?.status === 'paid' && (
                        <button
                          type="button"
                          disabled={updatingId === order._id}
                          onClick={() => handleRefund(order._id)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-800 hover:bg-purple-100 disabled:opacity-60"
                        >
                          {t('farmerOrders.issueRefund')}
                        </button>
                      )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
