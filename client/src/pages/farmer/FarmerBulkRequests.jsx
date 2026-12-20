import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  MessageSquarePlus,
  Phone,
  Repeat,
  Store,
  XCircle,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  localizeBulkStatus,
  localizeProduceName,
  localizeRecurring,
  localizeTimeSlot,
  localizeUnit,
} from '../../i18n/localizeDomain';
import { formatDate, formatPrice } from '../../utils/formatters';

const STATUS_BADGES = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  countered: 'bg-blue-50 text-blue-800 border-blue-200',
  accepted: 'bg-farm-100 text-farm-800 border-farm-200',
  converted_to_order: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-stone-100 text-stone-600 border-stone-200',
};

export default function FarmerBulkRequests() {
  const { t } = useTranslation();
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [counterDrafts, setCounterDrafts] = useState({});
  const [actingId, setActingId] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/bulk-requests/farmer', {
        params: filter ? { status: filter } : {},
      });
      setRequests(res.data.data.bulkRequests || []);
    } catch (err) {
      toast.error(err.message || 'Could not load bulk quote requests.');
    } finally {
      setLoading(false);
    }
  }, [filter, toast]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleRespond = async (reqId, action) => {
    const draft = counterDrafts[reqId] || {};
    if (action === 'counter' && (!draft.price || Number(draft.price) <= 0)) {
      toast.error('Please enter a valid counter-offer price per unit.');
      return;
    }

    setActingId(reqId);
    try {
      await api.patch(`/bulk-requests/${reqId}/respond`, {
        action,
        counterPricePerUnit:
          action === 'counter' ? Number(draft.price) : undefined,
        farmerNotes: draft.note || '',
      });
      toast.success(
        action === 'accept'
          ? 'Bulk quote accepted!'
          : action === 'counter'
          ? 'Counter-offer sent to restaurant!'
          : 'Bulk quote rejected.'
      );
      await loadRequests();
    } catch (err) {
      toast.error(err.message || 'Could not respond to bulk quote.');
    } finally {
      setActingId('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
          {t('farmerBulk.title')}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {t('farmerBulk.subtitle')}
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {['', 'pending', 'countered', 'accepted', 'converted_to_order', 'rejected'].map(
          (st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setFilter(st)}
              className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                filter === st
                  ? 'bg-farm-600 text-white'
                  : 'border border-earth-200 bg-white text-stone-700 hover:bg-earth-100'
              }`}
            >
              {st ? localizeBulkStatus(st) : t('farmerBulk.allRequests')}
            </button>
          )
        )}
      </div>

      {loading ? (
        <div className="mt-6 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-3xl border border-earth-200 bg-white"
            />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
          <Store className="mx-auto h-12 w-12 text-farm-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-bold text-stone-900">
            {t('farmerBulk.emptyTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-stone-600">
            {t('farmerBulk.emptySub')}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {requests.map((reqItem) => {
            const draft = counterDrafts[reqItem._id] || {
              price: String(reqItem.productId?.pricePerUnit || ''),
              note: '',
            };
            const canRespond = ['pending', 'countered'].includes(reqItem.status);
            const reqUnit = localizeUnit(reqItem.unit);

            return (
              <article
                key={reqItem._id}
                className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-earth-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-extrabold text-stone-900">
                        {localizeProduceName(reqItem.productId?.name)} — {reqItem.quantity}{' '}
                        {reqUnit}
                      </h2>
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
                    <p className="mt-1 text-sm font-medium text-stone-800">
                      {t('farmerBulk.buyerPrefix')}{' '}
                      {reqItem.buyerId?.businessName || reqItem.buyerId?.name}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-4 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                        {reqItem.buyerId?.phone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                        {t('farmerBulk.requiredPrefix')} {formatDate(reqItem.requiredDeliveryDate)} (
                        {localizeTimeSlot(reqItem.deliveryTimeSlot)})
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-stone-500">
                      {t('farmerBulk.standardPrice')}{' '}
                      {formatPrice(reqItem.productId?.pricePerUnit)}/
                      {reqUnit}
                    </p>
                    <p className="mt-0.5 font-display text-xl font-extrabold text-farm-800">
                      {t('farmerBulk.buyerOffer')} {formatPrice(reqItem.proposedPricePerUnit)}/
                      {reqUnit}
                    </p>
                    <p className="text-xs font-semibold text-stone-600">
                      {t('farmerBulk.totalDeal')}{' '}
                      {formatPrice(
                        reqItem.proposedPricePerUnit * reqItem.quantity
                      )}
                    </p>
                  </div>
                </div>

                {reqItem.notes && (
                  <p className="mt-3 rounded-xl bg-earth-50 p-3 text-xs text-stone-700">
                    <strong>{t('farmerBulk.restaurantNotes')}</strong> {reqItem.notes}
                  </p>
                )}

                {canRespond && (
                  <div className="mt-4 rounded-2xl border border-earth-200 bg-earth-50/60 p-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`counter-price-${reqItem._id}`}
                          className="mb-1 block text-xs font-semibold text-stone-700"
                        >
                          {t('farmerBulk.counterPriceLabel', { unit: reqUnit })}
                        </label>
                        <input
                          id={`counter-price-${reqItem._id}`}
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={draft.price}
                          onChange={(e) =>
                            setCounterDrafts((prev) => ({
                              ...prev,
                              [reqItem._id]: { ...draft, price: e.target.value },
                            }))
                          }
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`counter-note-${reqItem._id}`}
                          className="mb-1 block text-xs font-semibold text-stone-700"
                        >
                          {t('farmerBulk.noteToBuyerLabel')}
                        </label>
                        <input
                          id={`counter-note-${reqItem._id}`}
                          type="text"
                          value={draft.note}
                          onChange={(e) =>
                            setCounterDrafts((prev) => ({
                              ...prev,
                              [reqItem._id]: { ...draft, note: e.target.value },
                            }))
                          }
                          placeholder={t('farmerBulk.notePlaceholder')}
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={actingId === reqItem._id}
                        onClick={() => handleRespond(reqItem._id, 'accept')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t('farmerBulk.acceptOffer')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={actingId === reqItem._id}
                        onClick={() => handleRespond(reqItem._id, 'counter')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100"
                      >
                        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                        <span>{t('farmerBulk.sendCounter')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={actingId === reqItem._id}
                        onClick={() => handleRespond(reqItem._id, 'reject')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>{t('farmerBulk.reject')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {reqItem.status === 'converted_to_order' && reqItem.orderId && (
                  <div className="mt-4 flex justify-end">
                    <Link
                      to={`/orders/${
                        typeof reqItem.orderId === 'object'
                          ? reqItem.orderId._id
                          : reqItem.orderId
                      }`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-farm-700 hover:underline"
                    >
                      <span>{t('farmerBulk.viewCreatedOrder')}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
