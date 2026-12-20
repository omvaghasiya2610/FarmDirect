import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Package,
  Store,
  TrendingUp,
} from 'lucide-react';
import api from '../../services/api';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../../components/farmer/LanguageSwitcher';
import { useToast } from '../../context/ToastContext';
import {
  localizeCategory,
  localizeFarmName,
  localizeOrderStatus,
  localizePaymentMethod,
  localizePaymentStatus,
  localizeProduceName,
  localizeRole,
  localizeTimeSlot,
  localizeUnit,
} from '../../i18n/localizeDomain';
import { downloadCsvFile } from '../../utils/exporters';
import { formatDate, formatPrice } from '../../utils/formatters';

const CATEGORY_COLORS = ['#2f682b', '#ed9720', '#a66b3a', '#42833d'];

const NEXT_ACTION = {
  Placed: { next: 'Confirmed', labelKey: 'farmer.actionConfirm' },
  Confirmed: { next: 'Packed', labelKey: 'farmer.actionPack' },
  Packed: { next: 'Out for Delivery', labelKey: 'farmer.actionDispatch' },
  'Out for Delivery': { next: 'Delivered', labelKey: 'farmer.actionDeliver' },
};

const STATUS_BADGE = {
  Placed: 'bg-blue-50 text-blue-800 border-blue-200',
  Confirmed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Packed: 'bg-amber-50 text-amber-800 border-amber-200',
  'Out for Delivery': 'bg-harvest-100 text-harvest-600 border-amber-300',
  Delivered: 'bg-farm-100 text-farm-800 border-farm-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export default function FarmerDashboard() {
  const { t } = useTranslation();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [orderFilter, setOrderFilter] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/farmers/dashboard/analytics');
      setData(res.data.data);
    } catch (err) {
      toast.error(err.message || 'Could not load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleStatusUpdate = async (orderId, nextStatus) => {
    setUpdatingOrderId(orderId);
    try {
      await api.patch(`/orders/${orderId}/status`, { status: nextStatus });
      toast.success(`Order moved to ${nextStatus}`);
      await loadAnalytics();
    } catch (err) {
      toast.error(err.message || 'Could not update order status.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-3xl border border-earth-200 bg-white"
            />
          ))}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-3xl bg-white border border-earth-200" />
          <div className="h-80 animate-pulse rounded-3xl bg-white border border-earth-200" />
        </div>
      </div>
    );
  }

  const cards = data?.cards || {};
  const lowStockAlerts = data?.lowStockAlerts || [];
  const charts = data?.charts || {
    monthlySalesTrend: [],
    topSellingProducts: [],
    earningsByCategory: [],
  };
  const localizedCategoryChart = (charts.earningsByCategory || []).map((entry) => ({
    ...entry,
    category: localizeCategory(entry.category),
  }));
  const localizedTopChart = (charts.topSellingProducts || []).map((entry) => ({
    ...entry,
    name: localizeProduceName(entry.name),
  }));
  const recentOrders = (data?.recentOrders || []).filter((o) =>
    orderFilter ? o.status === orderFilter : true
  );
  const payoutHistory = data?.payoutHistory || [];
  const displayFarmName = data?.farmerProfile?.farmName
    ? localizeFarmName(data.farmerProfile.farmName)
    : localizeRole('farmer');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
            {displayFarmName} &bull; {t('farmer.dashboardTitle')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {t('farmer.dashboardSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher />
          <Link
            to="/farmer/products"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-farm-300 bg-white px-4 py-2 text-xs font-bold text-farm-800 hover:bg-farm-50"
          >
            <Package className="h-4 w-4" aria-hidden="true" />
            <span>{t('farmer.manageProducts')}</span>
          </Link>
          <Link
            to="/farmer/bulk-requests"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700"
          >
            <Store className="h-4 w-4" aria-hidden="true" />
            <span>
              {t('farmer.bulkQuotes')}
              {cards.pendingBulkQuotes > 0 ? ` (${cards.pendingBulkQuotes})` : ''}
            </span>
          </Link>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              {t('farmer.kpiTotalSales')}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-farm-50 text-farm-700">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {formatPrice(cards.totalSales)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {t('farmer.kpiAcrossOrders', { count: cards.totalOrders || 0 })}
          </p>
        </div>

        <div className="rounded-3xl border border-farm-200 bg-farm-50/70 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-farm-800">
              {t('farmer.kpiMonthEarnings')}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-farm-600 text-white">
              <IndianRupee className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-farm-900">
            {formatPrice(cards.thisMonthEarnings)}
          </p>
          <p className="mt-1 text-xs text-farm-800">
            {t('farmer.kpiRecordedEligible', {
              amount: formatPrice(cards.settledEarnings),
            })}
          </p>
        </div>

        <div className="rounded-3xl border border-earth-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              {t('farmer.kpiPendingOrders')}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-harvest-600">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {cards.pendingOrders || 0}
          </p>
          <Link
            to="/farmer/orders"
            className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-farm-700 hover:underline"
          >
            <span>{t('farmer.kpiOpenSchedule')}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        <div
          className={`rounded-3xl border p-5 shadow-sm ${
            lowStockAlerts.length > 0
              ? 'border-amber-300 bg-harvest-50/80'
              : 'border-earth-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              {t('farmer.kpiLowStock')}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-harvest-600 shadow-sm">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-stone-900">
            {cards.lowStockCount || 0}
          </p>
          <p className="mt-1 text-xs text-stone-600">
            {lowStockAlerts.length > 0
              ? lowStockAlerts
                  .slice(0, 2)
                  .map(
                    (a) =>
                      `${localizeProduceName(a.name)} (${a.availableStock} ${localizeUnit(a.unit)})`
                  )
                  .join(', ')
              : t('farmer.kpiStockHealthy')}
          </p>
        </div>
      </div>

      {/* Low Stock Banner if any */}
      {lowStockAlerts.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-harvest-50 px-5 py-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-harvest-600" aria-hidden="true" />
            <span className="font-bold">{t('farmer.restockNeeded')}</span>
            {lowStockAlerts.map((item) => (
              <span
                key={item._id}
                className="rounded-lg bg-white px-2.5 py-0.5 text-xs font-semibold text-stone-800 shadow-sm"
              >
                {t('farmer.stockLeft', {
                  name: localizeProduceName(item.name),
                  qty: item.availableStock,
                  unit: localizeUnit(item.unit),
                })}
              </span>
            ))}
          </div>
          <Link
            to="/farmer/products"
            className="text-xs font-bold text-farm-800 hover:underline"
          >
            {t('farmer.updateStockLink')}
          </Link>
        </div>
      )}

      {/* Recharts Analytics Grid */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Monthly Sales Trend */}
        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('farmer.chartSalesTitle')}
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            {t('farmer.chartSalesSub')}
          </p>

          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={charts.monthlySalesTrend}
                margin={{ top: 10, right: 15, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2f682b" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2f682b" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="earnGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ed9720" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#ed9720" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5d6bc" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#57534e' }} />
                <YAxis tick={{ fontSize: 12, fill: '#57534e' }} />
                <Tooltip
                  formatter={(value) => formatPrice(value)}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#d4ba91',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name={t('farmer.chartGrossSales')}
                  stroke="#2f682b"
                  strokeWidth={2.5}
                  fill="url(#salesGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="earnings"
                  name={t('farmer.chartNetEarnings')}
                  stroke="#ed9720"
                  strokeWidth={2.5}
                  fill="url(#earnGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Earnings by Category */}
        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('farmer.chartCategoryTitle')}
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            {t('farmer.chartCategorySub')}
          </p>

          {localizedCategoryChart.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-stone-400">
              {t('farmer.chartNoCategory')}
            </div>
          ) : (
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={localizedCategoryChart}
                    dataKey="revenue"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={4}
                  >
                    {localizedCategoryChart.map((_, index) => (
                      <Cell
                        key={index}
                        fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatPrice(value)} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Top-Selling Products */}
        <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm lg:col-span-12">
          <h2 className="font-display text-lg font-bold text-stone-900">
            {t('farmer.chartTopTitle')}
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            {t('farmer.chartTopSub')}
          </p>

          {localizedTopChart.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-stone-400">
              {t('farmer.chartTopEmpty')}
            </div>
          ) : (
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={localizedTopChart}
                  margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5d6bc" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#57534e' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#57534e' }} />
                  <Tooltip
                    formatter={(value, name) =>
                      name === t('farmer.chartRevenueLabel') ? formatPrice(value) : value
                    }
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#d4ba91',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="revenue"
                    name={t('farmer.chartRevenueLabel')}
                    fill="#2f682b"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Orders Table with Filters & Status Buttons */}
      <section className="mt-8 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-stone-900">
              {t('farmer.recentOrdersTitle')}
            </h2>
            <p className="text-xs text-stone-500">
              {t('farmer.recentOrdersSub')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={recentOrders.length === 0}
              onClick={() => {
                downloadCsvFile(
                  `farmdirect-orders-${orderFilter || 'all'}.csv`,
                  [
                    'Order Number',
                    'Created Date',
                    'Buyer',
                    'Delivery Date',
                    'Delivery Slot',
                    'Order Status',
                    'Payment Method',
                    'Payment Status',
                    'Grand Total (INR)',
                    'Farmer Net Payout (INR)',
                  ],
                  recentOrders.map((ord) => [
                    ord.orderNumber,
                    formatDate(ord.createdAt),
                    ord.customerId?.businessName || ord.customerId?.name || '',
                    formatDate(ord.deliverySlot?.date),
                    ord.deliverySlot?.timeSlot || '',
                    ord.status,
                    ord.payment?.method || '',
                    ord.payment?.status || '',
                    ord.totals?.grandTotal ?? 0,
                    ord.totals?.farmerPayoutAmount ?? 0,
                  ])
                );
                toast.success(t('common.exportCsv'));
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-earth-300 bg-white px-3 py-1 text-xs font-bold text-stone-700 hover:border-farm-400 hover:bg-earth-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-farm-700" aria-hidden="true" />
              {t('common.exportCsv')}
            </button>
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
                onClick={() => setOrderFilter(st)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  orderFilter === st
                    ? 'bg-farm-600 text-white'
                    : 'bg-earth-100 text-stone-700 hover:bg-earth-200'
                }`}
              >
                {st ? localizeOrderStatus(st) : t('common.all')}
              </button>
            ))}
          </div>
        </div>

        {recentOrders.length === 0 ? (
          <p className="mt-6 rounded-2xl bg-earth-50 p-8 text-center text-sm text-stone-500">
            {t('farmer.noMatchingOrders')}
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t('farmer.recentOrdersTitle')}
            className="table-wrapper mt-4 rounded-2xl border border-earth-100"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('farmer.colBuyer')),
                '--label-3': JSON.stringify(t('farmer.colSlot')),
                '--label-4': JSON.stringify(t('farmer.colPayout')),
                '--label-5': JSON.stringify(t('farmer.colStatus')),
                '--label-6': JSON.stringify(t('farmer.colUpdate')),
              }}
            >
              <thead className="bg-earth-50 text-xs font-bold uppercase text-stone-600">
                <tr>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colOrder')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colBuyer')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">
                    {t('farmer.colSlot')}
                  </th>
                  <th className="border-b border-earth-200 px-4 py-3">
                    {t('farmer.colPayout')}
                  </th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colStatus')}</th>
                  <th className="border-b border-earth-200 px-4 py-3 text-right">
                    {t('farmer.colUpdate')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {recentOrders.map((ord) => {
                  const action = NEXT_ACTION[ord.status];
                  return (
                    <tr key={ord._id} className="hover:bg-earth-50/40">
                      <th scope="row" className="px-4 py-3 font-bold text-stone-900">
                        <Link
                          to={`/orders/${ord._id}`}
                          className="hover:text-farm-700 hover:underline"
                        >
                          {ord.orderNumber}
                        </Link>
                      </th>
                      <td className="px-4 py-3 text-stone-700">
                        {ord.customerId?.businessName || ord.customerId?.name}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600">
                        {formatDate(ord.deliverySlot?.date)} •{' '}
                        {localizeTimeSlot(ord.deliverySlot?.timeSlot)}
                      </td>
                      <td className="px-4 py-3 font-bold text-farm-800">
                        {formatPrice(ord.totals?.farmerPayoutAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            STATUS_BADGE[ord.status] || ''
                          }`}
                        >
                          {localizeOrderStatus(ord.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {action ? (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord._id}
                            onClick={() =>
                              handleStatusUpdate(ord._id, action.next)
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-farm-600 px-3 py-1 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t(action.labelKey)}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-stone-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Earnings & Payout History */}
      <section className="mt-8 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-farm-600" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-stone-900">
              {t('farmer.payoutsTitle')}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={payoutHistory.length === 0}
              onClick={() => {
                downloadCsvFile(
                  'farmdirect-payout-history.csv',
                  [
                    'Order Number',
                    'Date',
                    'Payment Method',
                    'Order Status',
                    'Payment Status',
                    'Gross Amount (INR)',
                    'Commission %',
                    'Platform Commission (INR)',
                    'Recorded Farmer Payable (INR)',
                  ],
                  payoutHistory.map((row) => [
                    row.orderNumber,
                    formatDate(row.date),
                    row.paymentMethod,
                    row.orderStatus,
                    row.paymentStatus,
                    row.grossAmount ?? 0,
                    row.commissionPercent ?? 5,
                    row.commissionAmount ?? 0,
                    row.orderStatus === 'Cancelled' ? 0 : row.farmerPayoutAmount ?? 0,
                  ])
                );
                toast.success(t('common.exportCsv'));
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-earth-300 bg-white px-3 py-1 text-xs font-bold text-stone-700 hover:border-farm-400 hover:bg-earth-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-farm-700" aria-hidden="true" />
              {t('common.exportCsv')}
            </button>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
              {t('farmer.payoutsNoteBadge')}
            </span>
          </div>
        </div>
        <p className="mt-1 text-xs text-stone-500">
          {t('farmer.payoutsSub')}
        </p>

        {payoutHistory.length === 0 ? (
          <p className="mt-6 rounded-2xl bg-earth-50 p-8 text-center text-sm text-stone-500">
            {t('farmer.payoutsEmpty')}
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t('farmer.payoutsTitle')}
            className="table-wrapper mt-4 rounded-2xl border border-earth-100"
          >
            <table
              className="fd-table text-left text-sm"
              style={{
                '--label-2': JSON.stringify(t('farmer.colDate')),
                '--label-3': JSON.stringify(t('farmer.colMethod')),
                '--label-4': JSON.stringify(t('farmer.colGross')),
                '--label-5': JSON.stringify(t('farmer.colFee')),
                '--label-6': JSON.stringify(t('farmer.colRecordedPayable')),
                '--label-7': JSON.stringify(t('farmer.colPayment')),
              }}
            >
              <thead className="bg-earth-50 text-xs font-bold uppercase text-stone-600">
                <tr>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colOrder')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colDate')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colMethod')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colGross')}</th>
                  <th className="border-b border-earth-200 px-4 py-3">
                    {t('farmer.colFee')}
                  </th>
                  <th className="border-b border-earth-200 px-4 py-3">
                    {t('farmer.colRecordedPayable')}
                  </th>
                  <th className="border-b border-earth-200 px-4 py-3">{t('farmer.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {payoutHistory.map((row) => (
                  <tr key={row.orderId} className="hover:bg-earth-50/40">
                    <th scope="row" className="px-4 py-3 font-bold text-stone-900">
                      {row.orderNumber}
                    </th>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      {formatDate(row.date)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold uppercase text-stone-700">
                      {localizePaymentMethod(row.paymentMethod)}
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      {formatPrice(row.grossAmount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-500">
                      −{formatPrice(row.commissionAmount)} ({row.commissionPercent}%)
                    </td>
                    <td className="px-4 py-3 font-extrabold text-farm-800">
                      {row.orderStatus === 'Cancelled'
                        ? formatPrice(0)
                        : formatPrice(row.farmerPayoutAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                          row.paymentStatus === 'paid'
                            ? 'bg-farm-100 text-farm-800'
                            : row.paymentStatus === 'refunded'
                            ? 'bg-purple-100 text-purple-800'
                            : row.paymentStatus === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {localizePaymentStatus(row.paymentStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
