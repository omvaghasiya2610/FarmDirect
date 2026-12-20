import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  BadgeCheck,
  CheckCircle2,
  Flame,
  IndianRupee,
  MapPin,
  MessageSquare,
  RotateCw,
  Search,
  ShieldCheck,
  Tractor,
  Users,
  XCircle,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  localizeApprovalStatus,
  localizeFarmName,
  localizeOrderStatus,
  localizePaymentMethod,
  localizePaymentStatus,
  localizePlace,
  localizeRole,
} from '../../i18n/localizeDomain';
import { formatDate, formatPrice } from '../../utils/formatters';

export default function AdminPanel() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const rejectDialogRef = useRef(null);
  const cancelRejectRef = useRef(null);

  const [activeTab, setActiveTab] = useState('farmers');
  const [overview, setOverview] = useState(null);
  const [farmers, setFarmers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [farmerFilter, setFarmerFilter] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [notifStatusFilter, setNotifStatusFilter] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [signedInOnly, setSignedInOnly] = useState(false);

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actingId, setActingId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, farmRes, ordRes, notifRes, usrRes] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/farmers', {
          params: farmerFilter ? { status: farmerFilter } : {},
        }),
        api.get('/admin/orders', {
          params: {
            ...(orderStatusFilter ? { status: orderStatusFilter } : {}),
            ...(orderSearch.trim() ? { q: orderSearch.trim() } : {}),
          },
        }),
        api.get('/admin/notifications', {
          params: notifStatusFilter ? { status: notifStatusFilter } : {},
        }),
        api.get('/admin/users', {
          params: {
            ...(userRoleFilter ? { role: userRoleFilter } : {}),
            ...(signedInOnly ? { signedInOnly: 'true' } : {}),
          },
        }),
      ]);

      setOverview(ovRes.data.data);
      setFarmers(farmRes.data.data.farmers || []);
      setOrders(ordRes.data.data.orders || []);
      setNotifications(notifRes.data.data.notifications || []);
      setUsers(usrRes.data.data.users || []);
    } catch (err) {
      toast.error(err.message || 'Could not load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [
    farmerFilter,
    orderStatusFilter,
    orderSearch,
    notifStatusFilter,
    userRoleFilter,
    signedInOnly,
    toast,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleApproveFarmer = async (profileId) => {
    setActingId(profileId);
    try {
      const res = await api.patch(`/admin/farmers/${profileId}/approval`, {
        action: 'approve',
      });
      toast.success(res.data.message);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not approve farmer.');
    } finally {
      setActingId('');
    }
  };

  const openRejectDialog = (profile) => {
    setRejectTarget(profile);
    setRejectionReason('');
    rejectDialogRef.current?.showModal();
    cancelRejectRef.current?.focus();
  };

  const closeRejectDialog = () => {
    if (rejectDialogRef.current) {
      rejectDialogRef.current.returnValue = '';
      if (rejectDialogRef.current.open) rejectDialogRef.current.close();
    }
    setRejectTarget(null);
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setActingId(rejectTarget._id);
    try {
      const res = await api.patch(`/admin/farmers/${rejectTarget._id}/approval`, {
        action: 'reject',
        rejectionReason: rejectionReason.trim(),
      });
      toast.info(res.data.message);
      closeRejectDialog();
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not reject farmer.');
    } finally {
      setActingId('');
    }
  };

  const handleToggleUser = async (userId) => {
    setActingId(userId);
    try {
      const res = await api.patch(`/admin/users/${userId}/toggle-active`);
      toast.success(res.data.message);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not update user status.');
    } finally {
      setActingId('');
    }
  };

  const handleRetryNotification = async (notificationId) => {
    setActingId(notificationId);
    try {
      const res = await api.post(`/notifications/${notificationId}/retry`);
      const retried = res.data.data.notification;
      if (retried?.status === 'sent') {
        toast.success('WhatsApp notification resent successfully.');
      } else {
        toast.error(
          retried?.errorMessage ||
            res.data.message ||
            'Retry completed without delivery.'
        );
      }
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not resend WhatsApp notification.');
    } finally {
      setActingId('');
    }
  };

  const localeCode =
    i18n.language === 'gu' ? 'gu-IN' : i18n.language === 'hi' ? 'hi-IN' : 'en-IN';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3 py-1 text-xs font-bold text-white">
          <ShieldCheck className="h-3.5 w-3.5 text-harvest-400" aria-hidden="true" />
          {t('admin.badge')}
        </span>
        <h1 className="mt-2 font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
          {t('admin.title')}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {t('admin.subtitle')}
        </p>
      </div>

      {/* Integration Mode Banner */}
      {overview?.integrations && (
        <div className="mt-6 grid gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-950 sm:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-xl bg-white/80 px-3.5 py-2.5 ring-1 ring-amber-200/80">
            <div>
              <p className="font-bold text-stone-900">{t('admin.whatsappIntegrationTitle')}</p>
              <p className="mt-0.5 text-stone-600">
                {overview.integrations.whatsappLive
                  ? t('admin.whatsappLiveDesc')
                  : overview.integrations.whatsappEnabled
                  ? t('admin.whatsappMissingDesc')
                  : t('admin.whatsappDisabledDesc')}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                overview.integrations.whatsappLive
                  ? 'bg-farm-100 text-farm-800'
                  : 'bg-amber-200/80 text-amber-950'
              }`}
            >
              {overview.integrations.whatsappLive
                ? t('admin.sandboxLive')
                : overview.integrations.whatsappEnabled
                ? t('admin.configMissing')
                : t('admin.disabledBadge')}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3 rounded-xl bg-white/80 px-3.5 py-2.5 ring-1 ring-amber-200/80">
            <div>
              <p className="font-bold text-stone-900">{t('admin.razorpayIntegrationTitle')}</p>
              <p className="mt-0.5 text-stone-600">
                {overview.integrations.razorpayConfigured
                  ? t('admin.razorpayActiveDesc')
                  : overview.integrations.razorpayError || t('admin.razorpayUnavailableDesc')}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                overview.integrations.razorpayConfigured
                  ? 'bg-farm-100 text-farm-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              {overview.integrations.razorpayConfigured
                ? t('admin.gatewayActiveBadge')
                : t('admin.gatewayUnavailableBadge')}
            </span>
          </div>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-stone-500">
            <span>{t('admin.kpiOrdersTitle')}</span>
            <IndianRupee className="h-4 w-4 text-farm-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {formatPrice(overview?.financials?.simulatedPaymentsTotal || 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {t('admin.kpiOrdersSub', {
              paid: overview?.financials?.simulatedPaymentsCount || 0,
              total: overview?.orders?.total || 0,
              gross: formatPrice(overview?.financials?.grossVolume || 0),
            })}
          </p>
        </div>

        <div className="rounded-3xl border border-farm-200 bg-farm-50/70 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-farm-800">
            <span>{t('admin.kpiCommissionTitle')}</span>
            <CheckCircle2 className="h-4 w-4 text-farm-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-farm-900">
            {formatPrice(overview?.financials?.totalCommission || 0)}
          </p>
          <p className="mt-1 text-xs text-farm-800">
            {t('admin.kpiCommissionSub')}{' '}
            <strong className="font-bold">
              {formatPrice(overview?.financials?.totalFarmerPayouts || 0)}
            </strong>
          </p>
        </div>

        <div className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-stone-600">
            <span>{t('admin.kpiNotifTitle')}</span>
            <MessageSquare className="h-4 w-4 text-farm-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {overview?.notifications?.sent || 0}{' '}
            <span className="text-sm font-semibold text-farm-700">{t('admin.kpiNotifSent')}</span>
          </p>
          <p className="mt-1 text-xs text-stone-600">
            {t('admin.kpiNotifSub', {
              failed: overview?.notifications?.failed || 0,
              disabled: overview?.notifications?.disabled || 0,
            })}
          </p>
        </div>

        <div className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-stone-500">
            <span>{t('admin.kpiUsersTitle')}</span>
            <Users className="h-4 w-4 text-farm-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {overview?.users?.currentlySignedIn || 0}{' '}
            <span className="text-sm font-semibold text-farm-700">{t('admin.kpiUsersSignedIn')}</span>
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {t('admin.kpiUsersSub', {
              total: overview?.users?.total || 0,
              pending: overview?.farmers?.pending || 0,
            })}
          </p>
        </div>

        <div className="rounded-3xl border border-orange-200 bg-orange-50/70 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-orange-900">
            <span>{t('admin.kpiRescuedTitle')}</span>
            <Flame className="h-4 w-4 text-orange-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-orange-950">
            {t('admin.kgRescuedVal', { kg: overview?.impact?.rescuedKg || 0 })}
          </p>
          <p className="mt-1 text-xs text-orange-800">
            {t('admin.kpiRescuedSub', {
              deliveries: overview?.impact?.rescueOrdersDelivered || 0,
              active: overview?.impact?.activeFlashDealsCount || 0,
            })}
          </p>
        </div>
      </div>

      {/* Section Switcher Tabs */}
      <div className="mt-8 flex flex-wrap gap-2 border-b border-earth-200 pb-3" role="tablist">
        {[
          {
            id: 'farmers',
            label: t('admin.tabFarmers', { count: overview?.farmers?.pending || 0 }),
          },
          { id: 'orders', label: t('admin.tabOrders', { count: orders.length }) },
          {
            id: 'notifications',
            label: t('admin.tabNotifs', { count: notifications.length }),
          },
          {
            id: 'users',
            label: t('admin.tabUsers', {
              signedIn: overview?.users?.currentlySignedIn || 0,
              total: overview?.users?.total || users.length,
            }),
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-sm font-bold transition ${
              activeTab === tab.id
                ? 'bg-farm-600 text-white shadow-sm'
                : 'bg-white text-stone-700 border border-earth-200 hover:bg-earth-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Farmer Approvals */}
      {activeTab === 'farmers' && (
        <section className="mt-6">
          <div className="flex flex-wrap gap-2">
            {['', 'pending', 'approved', 'rejected'].map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setFarmerFilter(st)}
                className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                  farmerFilter === st
                    ? 'bg-stone-900 text-white'
                    : 'border border-earth-200 bg-white text-stone-700'
                }`}
              >
                {st ? localizeApprovalStatus(st) : t('admin.allFarms')}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {[...Array(2)].map((_, i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-3xl border border-earth-200 bg-white"
                />
              ))}
            </div>
          ) : farmers.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-earth-300 bg-white p-10 text-center text-sm text-stone-600">
              {t('admin.emptyFarmers')}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {farmers.map((fp) => (
                <article
                  key={fp._id}
                  className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-farm-100 text-farm-700">
                        <Tractor className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h2 className="font-display text-lg font-bold text-stone-900">
                            {localizeFarmName(fp.farmName)}
                          </h2>
                          {fp.isApproved && (
                            <BadgeCheck
                              className="h-4 w-4 text-farm-600"
                              aria-label={t('admin.verified')}
                            />
                          )}
                        </div>
                        <p className="text-xs text-stone-600">
                          {fp.userId?.name} • {fp.userId?.email} •{' '}
                          {fp.userId?.phone}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                        fp.approvalStatus === 'approved'
                          ? 'bg-farm-100 text-farm-800'
                          : fp.approvalStatus === 'rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {localizeApprovalStatus(fp.approvalStatus)}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                      {localizePlace(fp.location?.district)}, {localizePlace(fp.location?.state)}
                    </span>
                    <span>{t('admin.acres', { count: fp.farmSizeAcres })}</span>
                    <span>{t('admin.earningsPrefix')} {formatPrice(fp.totalEarnings || 0)}</span>
                  </div>

                  {fp.bio && (
                    <p className="mt-2.5 text-xs leading-relaxed text-stone-600">
                      {fp.bio}
                    </p>
                  )}

                  {fp.certifications?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {fp.certifications.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1 rounded-full bg-farm-50 px-2.5 py-0.5 text-[11px] font-semibold text-farm-800"
                        >
                          <Award className="h-3 w-3" aria-hidden="true" />
                          {c === 'Organic Certified' ? t('common.organicCertified') : c}
                        </span>
                      ))}
                    </div>
                  )}

                  {fp.rejectionReason && (
                    <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                      <strong>{t('admin.reasonPrefix')}</strong> {fp.rejectionReason}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-earth-100 pt-4">
                    {!fp.isApproved && (
                      <button
                        type="button"
                        disabled={actingId === fp._id}
                        onClick={() => handleApproveFarmer(fp._id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t('admin.approveFarm')}</span>
                      </button>
                    )}
                    {fp.approvalStatus !== 'rejected' && (
                      <button
                        type="button"
                        disabled={actingId === fp._id}
                        onClick={() => openRejectDialog(fp)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>{t('admin.reject')}</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Order Monitor */}
      {activeTab === 'orders' && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder={t('admin.searchOrderPlaceholder')}
                className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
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
                  onClick={() => setOrderStatusFilter(st)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    orderStatusFilter === st
                      ? 'bg-stone-900 text-white'
                      : 'border border-earth-200 bg-white text-stone-700'
                  }`}
                >
                  {st ? localizeOrderStatus(st) : t('common.all')}
                </button>
              ))}
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={t('admin.tabOrders', { count: orders.length })}
            className="table-wrapper mt-4 rounded-3xl border border-earth-200 bg-white shadow-sm"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('admin.colDateItems')),
                '--label-3': JSON.stringify(t('admin.colBuyer')),
                '--label-4': JSON.stringify(t('admin.colFarm')),
                '--label-5': JSON.stringify(t('admin.colTotal')),
                '--label-6': JSON.stringify(t('admin.colPayment')),
                '--label-7': JSON.stringify(t('admin.colStatus')),
              }}
            >
              <thead className="bg-earth-50 text-xs font-bold uppercase text-stone-600">
                <tr>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colOrderNum')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colDateItems')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colBuyer')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colFarm')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colTotalPayable')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colPayment')}</th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">{t('admin.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {orders.map((o) => (
                  <tr key={o._id} className="hover:bg-earth-50/40">
                    <th scope="row" className="px-4 py-3 font-bold text-stone-900">
                      <Link
                        to={`/orders/${o._id}`}
                        className="text-farm-700 hover:underline"
                      >
                        {o.orderNumber}
                      </Link>
                    </th>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div>{formatDate(o.createdAt)}</div>
                      <div className="text-[11px] text-stone-500">
                        {t('admin.itemsCount', { count: o.items?.length || 0 })}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      {o.customerId?.businessName || o.customerId?.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      {localizeFarmName(o.farmName)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-stone-900">
                        {formatPrice(o.totals?.grandTotal)}
                      </div>
                      <div className="text-[11px] font-semibold text-farm-700">
                        {t('admin.feePercentLine', {
                          pct: o.totals?.platformCommissionPercent ?? 5,
                          amount: formatPrice(o.totals?.platformCommissionAmount),
                        })}
                      </div>
                      <div className="text-[11px] font-semibold text-stone-600">
                        {t('admin.payablePendingRow')}{' '}
                        {o.status === 'Cancelled'
                          ? formatPrice(0)
                          : formatPrice(o.totals?.farmerPayoutAmount)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div className="font-bold uppercase">
                        {localizePaymentMethod(o.payment?.method)} &bull;{' '}
                        {localizePaymentStatus(o.payment?.status)}
                      </div>
                      {o.payment?.method === 'razorpay' && (
                        <div className="text-[10px] font-bold uppercase text-amber-800">
                          {t('common.testMode')}
                          {o.payment?.razorpayPaymentId
                            ? ` • ${o.payment.razorpayPaymentId}`
                            : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-stone-800">
                      {localizeOrderStatus(o.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 3: WhatsApp Notification Audit Logs */}
      {activeTab === 'notifications' && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {['', 'sent', 'failed', 'disabled'].map((st) => (
                <button
                  key={st || 'all'}
                  type="button"
                  onClick={() => setNotifStatusFilter(st)}
                  className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    notifStatusFilter === st
                      ? 'bg-stone-900 text-white'
                      : 'border border-earth-200 bg-white text-stone-700'
                  }`}
                >
                  {st === 'sent'
                    ? t('notifications.sent')
                    : st === 'failed'
                    ? t('notifications.failed')
                    : st === 'disabled'
                    ? t('notifications.disabled')
                    : t('admin.allLogs')}
                </button>
              ))}
            </div>
            <p className="text-xs text-stone-500">
              {t('admin.showingLogsCount', { count: notifications.length })}
            </p>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={t('admin.tabNotifs', { count: notifications.length })}
            className="table-wrapper mt-4 rounded-3xl border border-earth-200 bg-white shadow-sm"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('admin.colRecipient')),
                '--label-3': JSON.stringify(t('admin.colPhone')),
                '--label-4': JSON.stringify(t('admin.colType')),
                '--label-5': JSON.stringify(t('admin.colSidError')),
                '--label-6': JSON.stringify(t('admin.colStatus')),
                '--label-7': JSON.stringify(t('admin.colTimestamp')),
                '--label-8': JSON.stringify(t('admin.colAction')),
              }}
            >
              <thead className="bg-earth-50 text-xs font-bold uppercase text-stone-600">
                <tr>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('farmer.colOrder')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colRecipient')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colPhone')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colType')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colSidError')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colStatus')}
                  </th>
                  <th scope="col" className="border-b border-earth-200 px-4 py-3">
                    {t('admin.colSentAt')}
                  </th>
                  <th
                    scope="col"
                    className="border-b border-earth-200 px-4 py-3 text-right"
                  >
                    {t('admin.colAction')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {notifications.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-sm text-stone-500"
                    >
                      {t('admin.emptyNotifs')}
                    </td>
                  </tr>
                ) : (
                  notifications.map((n) => {
                    const isSim =
                      n.status === 'sent' &&
                      (n.isSimulated ||
                        n.providerMessageId?.startsWith('SM_sandbox_') ||
                        n.providerMessageId?.startsWith('SM_seed_'));
                    const notifStatusLabel = isSim
                      ? t('tracking.simulatedShort')
                      : n.status === 'sent'
                      ? t('notifications.sent')
                      : n.status === 'failed'
                      ? t('notifications.failed')
                      : n.status === 'disabled'
                      ? t('notifications.disabled')
                      : n.status;
                    return (
                      <tr key={n._id} className="hover:bg-earth-50/40">
                        <th scope="row" className="px-4 py-3 font-bold text-stone-900">
                          {n.orderId?._id ? (
                            <Link
                              to={`/orders/${n.orderId._id}`}
                              className="text-farm-700 hover:underline"
                            >
                              {n.orderId.orderNumber}
                            </Link>
                          ) : (
                            <span className="text-stone-400">{t('admin.systemSender')}</span>
                          )}
                        </th>
                        <td className="px-4 py-3 text-xs text-stone-700">
                          <div>
                            {n.recipientId?.businessName ||
                              n.recipientId?.name ||
                              t('admin.userFallback')}
                          </div>
                          <div className="text-[11px] text-stone-400">
                            {n.recipientId?.role ? localizeRole(n.recipientId.role) : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-stone-600">
                          {n.phone || t('common.na')}
                        </td>
                        <td className="px-4 py-3 text-xs capitalize text-stone-700">
                          {(n.notificationType || n.eventType || '').replace(
                            /_/g,
                            ' '
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-[11px] text-stone-600">
                          {n.providerMessageId ? (
                            <span className="font-mono text-stone-800">
                              {n.providerMessageId}
                            </span>
                          ) : (
                            <span className="text-red-700">
                              {n.errorMessage || '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              isSim
                                ? 'bg-amber-100 text-amber-900'
                                : n.status === 'sent'
                                ? 'bg-farm-100 text-farm-800'
                                : n.status === 'failed'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            {notifStatusLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-500">
                          {formatDate(n.sentAt || n.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {n.status === 'failed' ? (
                            <button
                              type="button"
                              disabled={actingId === n._id}
                              onClick={() => handleRetryNotification(n._id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-farm-600 px-3 py-1 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-50"
                            >
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {actingId === n._id
                                  ? t('admin.sendingBtn')
                                  : t('admin.resendBtn')}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-stone-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 4: User Management & Sign-In Activity */}
      {activeTab === 'users' && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {['', 'customer', 'farmer', 'restaurant', 'admin'].map((role) => (
                <button
                  key={role || 'all'}
                  type="button"
                  onClick={() => setUserRoleFilter(role)}
                  className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    userRoleFilter === role
                      ? 'bg-stone-900 text-white'
                      : 'border border-earth-200 bg-white text-stone-700'
                  }`}
                >
                  {role ? localizeRole(role) : t('admin.allRoles')}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-farm-200 bg-farm-50 px-3.5 py-1.5 text-xs font-bold text-farm-900">
              <input
                type="checkbox"
                checked={signedInOnly}
                onChange={(e) => setSignedInOnly(e.target.checked)}
                className="h-4 w-4 rounded accent-farm-600"
              />
              <span>{t('admin.signedInOnly')}</span>
            </label>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={t('admin.tabUsers', {
              signedIn: overview?.users?.currentlySignedIn || 0,
              total: overview?.users?.total || users.length,
            })}
            className="table-wrapper mt-4 rounded-3xl border border-earth-200 bg-white shadow-sm"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('admin.colContact')),
                '--label-3': JSON.stringify(t('admin.colRole')),
                '--label-4': JSON.stringify(t('admin.colSession')),
                '--label-5': JSON.stringify(t('admin.colLastLogin')),
                '--label-6': JSON.stringify(t('admin.colAccount')),
                '--label-7': JSON.stringify(t('admin.colControl')),
              }}
            >
              <thead className="bg-earth-50 text-xs font-bold uppercase text-stone-600">
                <tr>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colUser')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colContact')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colRole')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colSession')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colLastLogin')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('admin.colAccount')}</th>
                  <th className="border-b border-earth-200 px-4 py-3 text-right">
                    {t('admin.colControl')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-earth-50/40">
                    <th scope="row" className="px-4 py-3 font-bold text-stone-900">
                      <div>{u.businessName || u.name}</div>
                      <div className="text-[11px] font-normal text-stone-500">
                        {t('admin.joinedDate', { date: formatDate(u.createdAt) })}
                      </div>
                    </th>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div>{u.email}</div>
                      <div className="text-[11px] text-stone-500">{u.phone}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-farm-800">
                      {localizeRole(u.role)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          u.isSignedIn
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            u.isSignedIn ? 'bg-emerald-600' : 'bg-stone-400'
                          }`}
                          aria-hidden="true"
                        />
                        {u.isSignedIn
                          ? t('admin.signedInBadge')
                          : t('admin.signedOutBadge')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div>
                        {u.lastLoginAt
                          ? `${formatDate(u.lastLoginAt)} ${new Date(
                              u.lastLoginAt
                            ).toLocaleTimeString(localeCode, {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : t('admin.neverLoggedIn')}
                      </div>
                      <div className="text-[11px] text-stone-400">
                        {t('admin.totalLogins', { count: u.loginCount || 0 })}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          u.isActive
                            ? 'bg-farm-100 text-farm-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {u.isActive ? t('admin.activeBadge') : t('admin.suspendedBadge')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.role !== 'admin' ? (
                        <button
                          type="button"
                          disabled={actingId === u._id}
                          onClick={() => handleToggleUser(u._id)}
                          className={`rounded-lg border px-3 py-1 text-xs font-bold ${
                            u.isActive
                              ? 'border-red-200 text-red-700 hover:bg-red-50'
                              : 'border-farm-300 text-farm-800 hover:bg-farm-50'
                          }`}
                        >
                          {u.isActive ? t('admin.suspendBtn') : t('admin.activateBtn')}
                        </button>
                      ) : (
                        <span className="text-xs text-stone-400">{t('admin.protectedLabel')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Reject Farmer Modal */}
      <dialog
        ref={rejectDialogRef}
        aria-labelledby="reject-farmer-title"
        onClose={closeRejectDialog}
        className="w-full max-w-md rounded-3xl border border-earth-200 bg-white p-6 shadow-2xl"
      >
        <h1
          id="reject-farmer-title"
          className="font-display text-lg font-bold text-stone-900"
        >
          {t('admin.rejectModalTitle', {
            farm: localizeFarmName(rejectTarget?.farmName),
          })}
        </h1>
        <form onSubmit={handleConfirmReject} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="reject-reason"
              className="mb-1 block text-xs font-semibold text-stone-700"
            >
              {t('admin.rejectReasonLabel')}
            </label>
            <textarea
              id="reject-reason"
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder={t('admin.rejectPlaceholder')}
              className="w-full rounded-xl border border-stone-300 p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              ref={cancelRejectRef}
              type="button"
              onClick={closeRejectDialog}
              className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={actingId === rejectTarget?._id}
              className="min-h-[42px] rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              {t('admin.confirmReject')}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
