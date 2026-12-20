import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  MapPin,
  Plus,
  ShoppingBasket,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import {
  localizeFarmName,
  localizeProduceName,
  localizeTimeSlot,
  localizeUnit,
} from '../i18n/localizeDomain';
import RazorpayGatewayModal from '../components/payments/RazorpayGatewayModal';
import { formatPrice } from '../utils/formatters';
import { getStableIdempotencyKey } from '../utils/idempotency';
import {
  attachAccessibleValidation,
  validateAndFocusForm,
} from '../utils/formValidation';

const TIME_SLOT_VALUES = [
  '07:00 AM - 10:00 AM',
  '11:00 AM - 02:00 PM',
  '04:00 PM - 07:00 PM',
  '07:00 PM - 09:30 PM',
];

const getOffsetDateISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

export default function Checkout() {
  const { t } = useTranslation();
  const { user, syncSavedAddresses } = useAuth();
  const {
    items,
    farmGroups,
    itemsTotal,
    discountTotal,
    deliveryFeeTotal,
    grandTotal,
    hasPreHarvest,
    depositDueNowEstimate,
    clearCart,
  } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const formRef = useRef(null);
  const orderIdempotencyRef = useRef(null);
  const paymentIdempotencyRef = useRef(null);

  const defaultSavedAddr =
    (user?.savedAddresses || []).find((a) => a.isDefault) ||
    (user?.savedAddresses || [])[0] ||
    null;

  const [savedAddresses, setSavedAddresses] = useState(
    () => user?.savedAddresses || []
  );
  const [selectedAddressId, setSelectedAddressId] = useState(
    () => defaultSavedAddr?._id || 'custom'
  );
  const [street, setStreet] = useState(
    defaultSavedAddr?.street || user?.address?.street || ''
  );
  const [city, setCity] = useState(
    defaultSavedAddr?.city || user?.address?.city || ''
  );
  const [stateName, setStateName] = useState(
    defaultSavedAddr?.state || user?.address?.state || ''
  );
  const [pincode, setPincode] = useState(
    defaultSavedAddr?.pincode || user?.address?.pincode || ''
  );
  const [landmark, setLandmark] = useState(defaultSavedAddr?.landmark || '');
  const [phone, setPhone] = useState(defaultSavedAddr?.phone || user?.phone || '');
  const [saveAddressForFuture, setSaveAddressForFuture] = useState(false);
  const [newAddressLabel, setNewAddressLabel] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(getOffsetDateISO(1));
  const [timeSlot, setTimeSlot] = useState(TIME_SLOT_VALUES[0]);
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [reservationPaymentMode, setReservationPaymentMode] = useState('deposit');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [gatewayError, setGatewayError] = useState('');
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [useDemoSandbox, setUseDemoSandbox] = useState(false);
  const [paymentSession, setPaymentSession] = useState(null);
  const [createdOrderIds, setCreatedOrderIds] = useState([]);

  useEffect(() => {
    return attachAccessibleValidation(formRef.current);
  }, []);

  useEffect(() => {
    api
      .get('/payments/config')
      .then((res) => setPaymentConfig(res.data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!['customer', 'restaurant'].includes(user?.role)) return;
    api
      .get('/auth/addresses')
      .then((res) => {
        const list = res.data.data.savedAddresses || [];
        setSavedAddresses(list);
        syncSavedAddresses(list);
      })
      .catch(() => {});
  }, [user?.role, syncSavedAddresses]);

  const applySavedAddress = (addr) => {
    if (!addr) return;
    setSelectedAddressId(addr._id);
    setStreet(addr.street || '');
    setCity(addr.city || '');
    setStateName(addr.state || '');
    setPincode(addr.pincode || '');
    setLandmark(addr.landmark || '');
    setPhone(addr.phone || user?.phone || '');
    setSaveAddressForFuture(false);
  };

  if (items.length === 0 && !paymentSession && !gatewayError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <ShoppingBasket className="mx-auto h-12 w-12 text-farm-600" aria-hidden="true" />
        <h1 className="mt-3 font-display text-2xl font-bold text-stone-900">
          {t('checkout.emptyTitle')}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {t('checkout.emptySub')}
        </p>
        <Link
          to="/marketplace"
          className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          {t('checkout.browseMarketplace')}
        </Link>
      </div>
    );
  }

  const initiatePaymentForOrders = async (orderIds, explicitDemo = false) => {
    setGatewayError('');
    setSubmitting(true);
    try {
      const signature = `${orderIds.join(',')}:${Boolean(explicitDemo)}`;
      const idempotencyKey = getStableIdempotencyKey(
        paymentIdempotencyRef,
        signature
      );
      const payRes = await api.post(
        '/payments/create-order',
        {
          orderIds,
          useDemoSandbox: Boolean(explicitDemo),
        },
        {
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
        }
      );
      setPaymentSession(payRes.data.data);
    } catch (payErr) {
      const msg =
        payErr.message ||
        'Razorpay Test Gateway is unavailable. Please retry or check server configuration.';
      setGatewayError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setServerError('');
    setGatewayError('');

    if (!validateAndFocusForm(formRef.current)) {
      return;
    }

    const payload = {
      items: items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
      })),
      deliveryAddress: {
        street: street.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
        landmark: landmark.trim(),
        phone: phone.trim(),
      },
      deliverySlot: {
        date: deliveryDate,
        timeSlot,
      },
      paymentMethod,
      ...(hasPreHarvest ? { reservationPaymentMode } : {}),
      notes: notes.trim(),
    };

    setSubmitting(true);
    try {
      const orderIdempotencyKey = getStableIdempotencyKey(
        orderIdempotencyRef,
        JSON.stringify(payload)
      );
      const res = await api.post('/orders', payload, {
        headers: {
          'Idempotency-Key': orderIdempotencyKey,
        },
      });
      const createdOrders = res.data.data.orders || [];
      const orderIds = createdOrders.map((o) => o._id);
      orderIdempotencyRef.current = null;
      setCreatedOrderIds(orderIds);
      clearCart();

      if (saveAddressForFuture && ['customer', 'restaurant'].includes(user?.role)) {
        api
          .post('/auth/addresses', {
            label: newAddressLabel.trim() || 'Home',
            street: street.trim(),
            city: city.trim(),
            state: stateName.trim(),
            pincode: pincode.trim(),
            landmark: landmark.trim(),
            phone: phone.trim(),
            isDefault: savedAddresses.length === 0,
          })
          .then((addrRes) => {
            const list = addrRes.data.data.savedAddresses || [];
            setSavedAddresses(list);
            syncSavedAddresses(list);
          })
          .catch(() => {});
      }

      if (paymentMethod === 'razorpay') {
        await initiatePaymentForOrders(orderIds, useDemoSandbox);
        return;
      }

      toast.success(
        createdOrders.length > 1
          ? t('checkout.multiOrderToast', { count: createdOrders.length })
          : t('checkout.singleOrderToast', {
              number: createdOrders[0]?.orderNumber || '',
            })
      );
      if (createdOrders.length === 1) {
        navigate(`/orders/${createdOrders[0]._id}`, { replace: true });
      } else {
        navigate('/orders', { replace: true });
      }
    } catch (err) {
      setServerError(err.message || 'Could not place your order. Please verify your items.');
    } finally {
      setSubmitting(false);
    }
  };

  const navigateAfterPayment = (outcome, message) => {
    paymentIdempotencyRef.current = null;
    setPaymentSession(null);
    const statusParam =
      outcome === true || outcome === 'success'
        ? 'success'
        : outcome === 'cancelled'
        ? 'cancelled'
        : 'failed';

    if (statusParam === 'success') {
      toast.success(message || 'Payment verified and order confirmed!');
    } else if (statusParam === 'cancelled') {
      toast.info(
        `${message || 'Checkout cancelled.'} You can complete payment anytime via Pay Now.`
      );
    } else {
      toast.error(
        `${message || 'Payment failed.'} You can retry payment from My Orders.`
      );
    }
    if (createdOrderIds.length === 1) {
      navigate(`/orders/${createdOrderIds[0]}?payment=${statusParam}`, {
        replace: true,
      });
    } else {
      navigate(`/orders?payment=${statusParam}`, { replace: true });
    }
  };

  const todayISO = getOffsetDateISO(0);
  const preHarvestMinISO = items.reduce((latest, item) => {
    if (
      item.listingType === 'pre_harvest' &&
      item.expectedHarvestDate &&
      item.harvestStatus !== 'ready_to_ship'
    ) {
      const iso = new Date(item.expectedHarvestDate).toISOString().split('T')[0];
      return iso > latest ? iso : latest;
    }
    return latest;
  }, todayISO);
  const effectiveMinDateISO = preHarvestMinISO > todayISO ? preHarvestMinISO : todayISO;
  const maxDateISO = hasPreHarvest ? getOffsetDateISO(120) : getOffsetDateISO(14);
  const effectivePayableTotal =
    hasPreHarvest && reservationPaymentMode === 'deposit'
      ? depositDueNowEstimate
      : grandTotal;
  const harvestRemainingBalance = Math.max(
    0,
    Math.round((grandTotal - effectivePayableTotal) * 100) / 100
  );

  useEffect(() => {
    if (deliveryDate < effectiveMinDateISO) {
      setDeliveryDate(effectiveMinDateISO);
    }
  }, [effectiveMinDateISO, deliveryDate]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 id="checkout-heading" className="font-display text-2xl font-extrabold text-stone-900 sm:text-3xl">
        {t('checkout.title')}
      </h1>
      <p className="mt-1 text-sm text-stone-600">
        {t('checkout.subtitle')}
      </p>

      {serverError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      {gatewayError && createdOrderIds.length > 0 && (
        <div
          role="alert"
          className="mt-5 rounded-3xl border border-red-200 bg-red-50 p-5 text-sm text-red-950"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-display text-base font-extrabold text-red-900">
                {t('checkout.gatewayUnavailableTitle')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">
                {gatewayError}
              </p>
              <p className="mt-1 text-xs text-red-800">
                {t('checkout.gatewaySavedHint')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => initiatePaymentForOrders(createdOrderIds, false)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-60"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>{t('checkout.retryGatewayBtn')}</span>
                </button>
                <Link
                  to={
                    createdOrderIds.length === 1
                      ? `/orders/${createdOrderIds[0]}`
                      : '/orders'
                  }
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-earth-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 hover:bg-earth-50"
                >
                  {t('checkout.viewSavedOrders')}
                </Link>
                {paymentConfig?.demoSandboxAvailable && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => initiatePaymentForOrders(createdOrderIds, true)}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-amber-300 bg-amber-100 px-4 py-2 text-xs font-bold text-amber-950 hover:bg-amber-200 disabled:opacity-60"
                  >
                    {t('checkout.explicitDemoBtn')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {items.length > 0 && (
      <form
        ref={formRef}
        method="POST"
        onSubmit={handlePlaceOrder}
        aria-labelledby="checkout-heading"
        noValidate
        className="mt-6 grid gap-8 lg:grid-cols-12"
      >
        <div className="space-y-6 lg:col-span-7">
          {/* Delivery Address Section (autofill-address-form) */}
          <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-900">
                <MapPin className="h-5 w-5 text-farm-600" aria-hidden="true" />
                {t('checkout.addressTitle')}
              </h2>
              <Link
                to="/profile"
                className="text-xs font-semibold text-farm-700 hover:underline"
              >
                {t('checkout.manageAddresses')}
              </Link>
            </div>

            {savedAddresses.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-stone-600">
                  {t('checkout.savedAddressesLabel')}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {savedAddresses.map((addr) => {
                    const active = selectedAddressId === addr._id;
                    return (
                      <button
                        key={addr._id}
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className={`rounded-2xl border px-3.5 py-2 text-left text-xs transition ${
                          active
                            ? 'border-farm-600 bg-farm-50 text-farm-950 ring-1 ring-farm-600'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-farm-300'
                        }`}
                      >
                        <span className="font-bold">
                          {addr.label || t('checkout.savedFallback')}
                          {addr.isDefault ? ` ${t('checkout.defaultTag')}` : ''}
                        </span>
                        <span className="block max-w-[210px] truncate text-[11px] text-stone-500">
                          {addr.street}, {addr.city}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSelectedAddressId('custom')}
                    className={`inline-flex items-center gap-1 rounded-2xl border px-3.5 py-2 text-xs font-semibold transition ${
                      selectedAddressId === 'custom'
                        ? 'border-farm-600 bg-farm-50 text-farm-900'
                        : 'border-dashed border-stone-300 bg-earth-50 text-stone-700 hover:border-farm-400'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('checkout.newAddressBtn')}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="field-group flex flex-col sm:col-span-2">
                <label htmlFor="chk-street" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('checkout.streetLabel')} <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="chk-street"
                  name="street"
                  rows={2}
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  autoComplete="street-address"
                  data-error="chk-street-err"
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder={t('checkout.streetPlaceholder')}
                />
                <div
                  id="chk-street-err"
                  className="form-error-msg mt-1 items-center gap-1 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('checkout.streetErr')}</span>
                </div>
              </div>

              <div className="field-group flex flex-col">
                <label htmlFor="chk-city" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('checkout.cityLabel')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="chk-city"
                  name="city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  autoComplete="address-level2"
                  data-error="chk-city-err"
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder="Pune"
                />
                <div
                  id="chk-city-err"
                  className="form-error-msg mt-1 items-center gap-1 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('checkout.cityErr')}</span>
                </div>
              </div>

              <div className="field-group flex flex-col">
                <label htmlFor="chk-state" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('checkout.stateLabel')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="chk-state"
                  name="state"
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  autoComplete="address-level1"
                  data-error="chk-state-err"
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder="Maharashtra"
                />
                <div
                  id="chk-state-err"
                  className="form-error-msg mt-1 items-center gap-1 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('checkout.stateErr')}</span>
                </div>
              </div>

              <div className="field-group flex flex-col">
                <label htmlFor="chk-pincode" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('checkout.pincodeLabel')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="chk-pincode"
                  name="pincode"
                  type="text"
                  inputMode="numeric"
                  required
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  autoComplete="postal-code"
                  data-error="chk-pin-err"
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder="411001"
                />
                <div
                  id="chk-pin-err"
                  className="form-error-msg mt-1 items-center gap-1 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('checkout.pincodeErr')}</span>
                </div>
              </div>

              <div className="field-group flex flex-col">
                <label htmlFor="chk-phone" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('checkout.phoneLabel')} <span className="text-red-600">*</span>
                </label>
                <input
                  id="chk-phone"
                  name="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  inputMode="tel"
                  data-error="chk-phone-err"
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder="+91 9876543210"
                />
                <div
                  id="chk-phone-err"
                  className="form-error-msg mt-1 items-center gap-1 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('checkout.phoneErr')}</span>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="chk-landmark" className="mb-1 block text-sm font-semibold text-stone-800">
                  {t('checkout.landmarkLabel')}
                </label>
                <input
                  id="chk-landmark"
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                  placeholder={t('checkout.landmarkPlaceholder')}
                />
              </div>

              {['customer', 'restaurant'].includes(user?.role) &&
                selectedAddressId === 'custom' && (
                  <div className="sm:col-span-2 rounded-2xl border border-earth-200 bg-earth-50/70 p-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                      <input
                        type="checkbox"
                        checked={saveAddressForFuture}
                        onChange={(e) => setSaveAddressForFuture(e.target.checked)}
                        className="h-4 w-4 rounded text-farm-600"
                      />
                      <span>{t('checkout.saveAddressCheckbox')}</span>
                    </label>
                    {saveAddressForFuture && (
                      <input
                        type="text"
                        value={newAddressLabel}
                        onChange={(e) => setNewAddressLabel(e.target.value)}
                        placeholder={t('checkout.addressLabelPlaceholder')}
                        aria-label={t('checkout.newAddressLabelAria')}
                        className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
                      />
                    )}
                  </div>
                )}
            </div>
          </section>

          {/* Delivery Date & Time Slot Section */}
          <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-900">
              <CalendarClock className="h-5 w-5 text-farm-600" aria-hidden="true" />
              {t('checkout.scheduleTitle')}
            </h2>

            <div className="mt-4 space-y-5">
              <div>
                <label htmlFor="chk-date" className="mb-1.5 block text-sm font-semibold text-stone-800">
                  {t('checkout.preferredDate')} <span className="text-red-600">*</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="chk-date"
                    type="date"
                    required
                    min={effectiveMinDateISO}
                    max={maxDateISO}
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="form-control rounded-xl border border-stone-300 px-3.5 py-2"
                  />
                  {!hasPreHarvest &&
                    [
                      { label: t('checkout.todayBtn'), offset: 0 },
                      { label: t('checkout.tomorrowBtn'), offset: 1 },
                      { label: t('checkout.inTwoDaysBtn'), offset: 2 },
                    ].map((quick) => {
                      const val = getOffsetDateISO(quick.offset);
                      return (
                        <button
                          key={quick.offset}
                          type="button"
                          onClick={() => setDeliveryDate(val)}
                          className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                            deliveryDate === val
                              ? 'border-farm-600 bg-farm-50 text-farm-800'
                              : 'border-stone-200 bg-white text-stone-600 hover:border-farm-300'
                          }`}
                        >
                          {quick.label}
                        </button>
                      );
                    })}
                </div>
                {hasPreHarvest && (
                  <p className="mt-1.5 text-xs font-medium text-indigo-800">
                    {t('checkout.preHarvestDateHint', { date: effectiveMinDateISO })}
                  </p>
                )}
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-stone-800">
                  {t('checkout.selectTimeSlot')} <span className="text-red-600">*</span>
                </legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {TIME_SLOT_VALUES.map((slotVal) => {
                    const selected = timeSlot === slotVal;
                    return (
                      <label
                        key={slotVal}
                        className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-sm transition ${
                          selected
                            ? 'border-farm-600 bg-farm-50 font-semibold text-farm-900'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-farm-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="timeSlot"
                          value={slotVal}
                          checked={selected}
                          onChange={(e) => setTimeSlot(e.target.value)}
                          className="h-4 w-4 accent-farm-600"
                        />
                        <span>{localizeTimeSlot(slotVal)}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label htmlFor="chk-notes" className="mb-1 block text-sm font-semibold text-stone-800">
                  {t('checkout.specialInstructions')}
                </label>
                <textarea
                  id="chk-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
                  placeholder={t('checkout.specialPlaceholder')}
                />
              </div>
            </div>
          </section>

          {/* Payment Method */}
          <section className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            {hasPreHarvest && (
              <fieldset className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
                <legend className="px-1 text-xs font-bold uppercase tracking-wider text-indigo-900">
                  {t('checkout.preHarvestPlanTitle')}
                </legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border bg-white p-3 text-xs transition ${
                      reservationPaymentMode === 'deposit'
                        ? 'border-indigo-600 ring-1 ring-indigo-600'
                        : 'border-stone-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reservationPaymentMode"
                      value="deposit"
                      checked={reservationPaymentMode === 'deposit'}
                      onChange={(e) => setReservationPaymentMode(e.target.value)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <div>
                      <p className="font-bold text-stone-900">
                        {t('checkout.payDepositNow', {
                          amount: formatPrice(depositDueNowEstimate),
                        })}
                      </p>
                      <p className="mt-0.5 text-stone-600">
                        {t('checkout.payDepositDesc', {
                          balance: formatPrice(
                            Math.max(0, grandTotal - depositDueNowEstimate)
                          ),
                        })}
                      </p>
                    </div>
                  </label>
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border bg-white p-3 text-xs transition ${
                      reservationPaymentMode === 'full'
                        ? 'border-indigo-600 ring-1 ring-indigo-600'
                        : 'border-stone-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reservationPaymentMode"
                      value="full"
                      checked={reservationPaymentMode === 'full'}
                      onChange={(e) => setReservationPaymentMode(e.target.value)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <div>
                      <p className="font-bold text-stone-900">
                        {t('checkout.payFullNow', { amount: formatPrice(grandTotal) })}
                      </p>
                      <p className="mt-0.5 text-stone-600">
                        {t('checkout.payFullDesc')}
                      </p>
                    </div>
                  </label>
                </div>
              </fieldset>
            )}

            <fieldset>
              <legend className="font-display text-lg font-bold text-stone-900">
                {t('checkout.paymentMethodTitle')}
              </legend>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    paymentMethod === 'cod'
                      ? 'border-farm-600 bg-farm-50'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="cod"
                    checked={paymentMethod === 'cod'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mt-1 h-4 w-4 accent-farm-600"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-stone-900">
                      <Banknote className="h-4 w-4 text-farm-600" aria-hidden="true" />
                      <span>{t('checkout.codTitle')}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-600">
                      {t('checkout.codDesc')}
                    </p>
                  </div>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    paymentMethod === 'razorpay'
                      ? 'border-farm-600 bg-farm-50'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="razorpay"
                    checked={paymentMethod === 'razorpay'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mt-1 h-4 w-4 accent-farm-600"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 font-bold text-stone-900">
                      <CreditCard className="h-4 w-4 text-farm-600" aria-hidden="true" />
                      <span>{t('checkout.razorpayTitle')}</span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-900">
                        {t('common.testMode')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-600">
                      {t('checkout.razorpayDesc')}
                    </p>
                  </div>
                </label>
              </div>

              {paymentMethod === 'razorpay' && (
                <div className="mt-4 space-y-2.5">
                  {paymentConfig && !paymentConfig.razorpayConfigured && (
                    <div
                      role="status"
                      className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
                    >
                      <strong>{t('checkout.gatewayNotice')}</strong>{' '}
                      {paymentConfig.gatewayError ||
                        'Razorpay TEST credentials are not configured on the backend.'}
                    </div>
                  )}

                  {paymentConfig?.demoSandboxAvailable && (
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-earth-200 bg-earth-50/70 px-3.5 py-2.5 text-xs text-stone-700">
                      <input
                        type="checkbox"
                        checked={useDemoSandbox}
                        onChange={(e) => setUseDemoSandbox(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-amber-600"
                      />
                      <span>
                        {t('checkout.devFallbackLabel')}
                      </span>
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          </section>
        </div>

        {/* Sticky Order Review */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-lg font-bold text-stone-900">
              {farmGroups.length > 1
                ? t('checkout.reviewOrdersTitle')
                : t('checkout.reviewOrderTitle')}
            </h2>

            <div className="mt-4 space-y-4">
              {farmGroups.map((group) => (
                <div
                  key={group.farmerId}
                  className="rounded-2xl border border-earth-100 bg-earth-50/60 p-4"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-farm-800">
                    {localizeFarmName(group.farmName)}
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {group.items.map((item) => (
                      <li
                        key={item.productId}
                        className="flex justify-between text-stone-700"
                      >
                        <span>
                          {localizeProduceName(item.name)} &times; {item.quantity}{' '}
                          {localizeUnit(item.unit)}
                        </span>
                        <span className="font-semibold text-stone-900">
                          {formatPrice(item.lineSubtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex justify-between border-t border-earth-200 pt-2 text-xs text-stone-600">
                    <span>{t('checkout.deliveryFee')}</span>
                    <span>
                      {group.deliveryFee === 0
                        ? t('common.free')
                        : formatPrice(group.deliveryFee)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <dl className="mt-5 space-y-2 border-t border-earth-100 pt-4 text-sm">
              <div className="flex justify-between text-stone-600">
                <dt>{t('checkout.grossTotal')}</dt>
                <dd>{formatPrice(itemsTotal)}</dd>
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between font-semibold text-farm-700">
                  <dt>{t('checkout.bulkDiscounts')}</dt>
                  <dd>−{formatPrice(discountTotal)}</dd>
                </div>
              )}
              <div className="flex justify-between text-stone-600">
                <dt>{t('checkout.deliveryTotal')}</dt>
                <dd>
                  {deliveryFeeTotal === 0 ? t('common.free') : formatPrice(deliveryFeeTotal)}
                </dd>
              </div>
              {hasPreHarvest && reservationPaymentMode === 'deposit' && (
                <>
                  <div className="flex justify-between text-xs text-stone-500">
                    <dt>{t('checkout.totalContract')}</dt>
                    <dd>{formatPrice(grandTotal)}</dd>
                  </div>
                  <div className="flex justify-between text-xs font-semibold text-indigo-800">
                    <dt>{t('checkout.balanceOnHarvest')}</dt>
                    <dd>{formatPrice(harvestRemainingBalance)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between border-t border-earth-100 pt-3 text-base font-extrabold text-stone-900">
                <dt>
                  {hasPreHarvest && reservationPaymentMode === 'deposit'
                    ? t('checkout.depositPayableNow')
                    : t('checkout.totalPayable')}
                </dt>
                <dd className="font-display text-2xl text-farm-800">
                  {formatPrice(effectivePayableTotal)}
                </dd>
              </div>
            </dl>

            <button
              type="submit"
              disabled={submitting}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-farm-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span>
                {submitting
                  ? t('checkout.placingOrder')
                  : hasPreHarvest && reservationPaymentMode === 'deposit'
                  ? t('checkout.reserveWithDeposit', {
                      amount: formatPrice(effectivePayableTotal),
                    })
                  : t('checkout.placeOrderBtn', {
                      amount: formatPrice(effectivePayableTotal),
                    })}
              </span>
            </button>
          </div>
        </aside>
      </form>
      )}

      <RazorpayGatewayModal
        session={paymentSession}
        user={user}
        onSuccess={() =>
          navigateAfterPayment('success', t('checkout.paymentConfirmedShort'))
        }
        onFailure={(msg, outcome) =>
          navigateAfterPayment(outcome === 'cancelled' ? 'cancelled' : 'failed', msg)
        }
        onClose={() =>
          navigateAfterPayment('cancelled', t('checkout.cancelledShort'))
        }
      />
    </div>
  );
}
