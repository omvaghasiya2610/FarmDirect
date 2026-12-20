import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/formatters';

export default function Notifications() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [notifications, setNotifications] = useState([]);
  const [summary, setSummary] = useState({ sent: 0, failed: 0, pending: 0 });
  const [isLiveTwilio, setIsLiveTwilio] = useState(true);
  const [whatsappDiagnostic, setWhatsappDiagnostic] = useState('');
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filter) params.status = filter;
      const res = await api.get('/notifications/my', { params });
      setNotifications(res.data.data.notifications || []);
      setSummary(res.data.data.summary || { sent: 0, failed: 0, pending: 0 });
      setIsLiveTwilio(Boolean(res.data.data.isLiveTwilioConfigured));
      setWhatsappDiagnostic(res.data.data.whatsappDiagnostic || '');
    } catch (err) {
      toast.error(err.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [filter, toast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleRetry = async (id) => {
    setRetryingId(id);
    try {
      const res = await api.post(`/notifications/${id}/retry`);
      const updated = res.data.data.notification;
      if (updated.status === 'sent') {
        toast.success(t('notifications.deliveredToast'));
      } else {
        toast.error(t('notifications.retryFailedToast'));
      }
      await loadNotifications();
    } catch (err) {
      toast.error(err.message || t('notifications.retryFailedToast'));
    } finally {
      setRetryingId('');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
            {t('notifications.title')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {t('notifications.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-farm-100 px-3 py-1 text-farm-800">
            {t('notifications.sentCount', { count: summary.sent || 0 })}
          </span>
          {summary.failed > 0 && (
            <span className="rounded-full bg-red-100 px-3 py-1 text-red-700">
              {t('notifications.failedCount', { count: summary.failed })}
            </span>
          )}
          {summary.disabled > 0 && (
            <span className="rounded-full bg-stone-200 px-3 py-1 text-stone-700">
              {t('notifications.disabledCount', { count: summary.disabled })}
            </span>
          )}
        </div>
      </div>

      {!isLiveTwilio && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-bold">{t('notifications.sandboxNoticeTitle')}</p>
            <p className="mt-1 leading-relaxed text-amber-900">
              {whatsappDiagnostic || t('notifications.sandboxNoticeFallback')}{' '}
              {t('notifications.sandboxNoticeSuffix')}
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {[
          { value: '', label: t('notifications.all') },
          { value: 'sent', label: t('notifications.sent') },
          { value: 'failed', label: t('notifications.failed') },
          { value: 'disabled', label: t('notifications.disabled') },
        ].map((tab) => (
          <button
            key={tab.value || 'all'}
            type="button"
            onClick={() => setFilter(tab.value)}
            className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              filter === tab.value
                ? 'bg-farm-600 text-white'
                : 'border border-earth-200 bg-white text-stone-700 hover:bg-earth-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6 space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white border border-earth-200" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
          <MessageSquare className="mx-auto h-12 w-12 text-farm-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-stone-900">
            {t('notifications.emptyTitle')}
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            {t('notifications.emptySub')}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {notifications.map((n) => (
            <article
              key={n._id}
              className="rounded-2xl border border-earth-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const isSim =
                      n.status === 'sent' &&
                      (n.isSimulated ||
                        n.providerMessageId?.startsWith('SM_sandbox_') ||
                        n.providerMessageId?.startsWith('SM_seed_'));
                    const statusLabel = isSim
                      ? t('notifications.simulatedTag')
                      : n.status === 'sent'
                      ? t('notifications.sent')
                      : n.status === 'failed'
                      ? t('notifications.failed')
                      : n.status === 'disabled'
                      ? t('notifications.disabled')
                      : n.status;
                    return (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                          isSim
                            ? 'bg-amber-100 text-amber-900'
                            : n.status === 'sent'
                            ? 'bg-farm-100 text-farm-800'
                            : n.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : n.status === 'disabled'
                            ? 'bg-stone-200 text-stone-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {n.status === 'sent' && !isSim ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {statusLabel}
                      </span>
                    );
                  })()}
                  <span className="text-xs font-semibold text-stone-500">
                    {t('notifications.toLabel')} {n.phone || t('common.na')}
                  </span>
                  {n.orderId?.orderNumber && (
                    <Link
                      to={`/orders/${n.orderId._id}`}
                      className="text-xs font-bold text-farm-700 hover:underline"
                    >
                      {t('notifications.orderPrefix')} {n.orderId.orderNumber}
                    </Link>
                  )}
                </div>

                <span className="text-xs text-stone-400">
                  {formatDate(n.createdAt)} •{' '}
                  {new Date(n.createdAt).toLocaleTimeString(
                    i18n.language === 'gu'
                      ? 'gu-IN'
                      : i18n.language === 'hi'
                      ? 'hi-IN'
                      : 'en-IN',
                    {
                      hour: '2-digit',
                      minute: '2-digit',
                    }
                  )}
                </span>
              </div>

              <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-earth-50 p-3.5 font-sans text-xs leading-relaxed text-stone-800">
                {n.messageBody}
              </pre>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                <span>
                  {n.providerMessageId
                    ? `${t('notifications.sidPrefix')} ${n.providerMessageId}`
                    : n.errorMessage
                    ? `${t('notifications.errorPrefix')} ${n.errorMessage}`
                    : t('notifications.pendingLabel')}
                  {n.retryCount > 0 ? ` • ${t('notifications.retriesCount', { count: n.retryCount })}` : ''}
                </span>

                {n.status === 'failed' && (
                  <button
                    type="button"
                    disabled={retryingId === n._id}
                    onClick={() => handleRetry(n._id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-farm-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {retryingId === n._id
                        ? t('notifications.retrying')
                        : t('notifications.retrySend')}
                    </span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
