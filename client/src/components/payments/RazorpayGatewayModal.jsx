import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import api from '../../services/api';
import { formatPrice } from '../../utils/formatters';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.remove();
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function RazorpayGatewayModal({
  session,
  user,
  onSuccess,
  onFailure,
  onClose,
}) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const openedOrderIdRef = useRef('');
  const onSuccessRef = useRef(onSuccess);
  const onFailureRef = useRef(onFailure);
  const onCloseRef = useRef(onClose);
  const [channel, setChannel] = useState('upi');
  const [upiId, setUpiId] = useState('success@razorpay');
  const [cardNumber, setCardNumber] = useState('4111 1111 1111 1111');
  const [cardName, setCardName] = useState(user?.name || 'FarmDirect Buyer');
  const [cardExp, setCardExp] = useState('12/28');
  const [cardCsc, setCardCsc] = useState('123');
  const [bankName, setBankName] = useState('HDFC Bank');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onFailureRef.current = onFailure;
    onCloseRef.current = onClose;
  }, [onSuccess, onFailure, onClose]);

  // Open official Razorpay Test Checkout when session is created via Razorpay API
  useEffect(() => {
    if (!session || session.isDemoMode) {
      openedOrderIdRef.current = '';
      return;
    }
    if (openedOrderIdRef.current === session.razorpayOrderId) {
      return;
    }
    openedOrderIdRef.current = session.razorpayOrderId;

    let cancelled = false;
    (async () => {
      if (!session.keyId || !String(session.keyId).startsWith('rzp_test_')) {
        onFailureRef.current?.(
          'Razorpay Test Key is missing or invalid. Live Mode keys are blocked.',
          'failed'
        );
        return;
      }

      const loaded = await loadRazorpayScript();
      if (cancelled) return;
      if (!loaded || !window.Razorpay) {
        onFailureRef.current?.(
          'Could not load official Razorpay Checkout SDK (checkout.razorpay.com). Check your network connection or browser blockers.',
          'failed'
        );
        return;
      }

      try {
        const rzp = new window.Razorpay({
          key: session.keyId,
          amount: session.amountPaise,
          currency: session.currency || 'INR',
          name: 'FarmDirect Marketplace',
          description: 'Direct Farm Produce Order (Test Mode)',
          order_id: session.razorpayOrderId,
          prefill: {
            name: user?.name || '',
            email: user?.email || '',
            contact: user?.phone || '',
          },
          theme: { color: '#2f682b' },
          handler: async (response) => {
            try {
              const res = await api.post('/payments/verify', {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                orderIds: session.orderIds,
              });
              onSuccessRef.current?.(res.data.data);
            } catch (err) {
              onFailureRef.current?.(
                err.message || 'Server signature verification failed.',
                'failed'
              );
            }
          },
          modal: {
            ondismiss: async () => {
              await api
                .post('/payments/mark-failed', {
                  orderIds: session.orderIds,
                  status: 'cancelled',
                  reason: 'Razorpay Test Checkout cancelled before completion',
                })
                .catch(() => {});
              onFailureRef.current?.(
                'Payment checkout cancelled before completion.',
                'cancelled'
              );
            },
          },
        });

        rzp.on('payment.failed', async (resp) => {
          const failMsg =
            resp?.error?.description || 'Razorpay test payment failed.';
          await api
            .post('/payments/mark-failed', {
              orderIds: session.orderIds,
              status: 'failed',
              reason: failMsg,
            })
            .catch(() => {});
          onFailureRef.current?.(failMsg, 'failed');
        });

        rzp.open();
      } catch (sdkErr) {
        onFailureRef.current?.(
          sdkErr?.message || 'Unable to launch official Razorpay Checkout.',
          'failed'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    session?.razorpayOrderId,
    session?.isDemoMode,
    session?.keyId,
    session?.amountPaise,
    session?.currency,
    session?.orderIds,
    user?.name,
    user?.email,
    user?.phone,
  ]);

  // Open native modal dialog when running in local test-mode sandbox
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (session?.isDemoMode && !dialog.open) {
      dialog.showModal();
    } else if (!session?.isDemoMode && dialog.open) {
      dialog.close();
    }
  }, [session]);

  if (!session || !session.isDemoMode) {
    return null;
  }

  const handleClose = async () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      if (dialogRef.current.open) dialogRef.current.close();
    }
    await api
      .post('/payments/mark-failed', {
        orderIds: session.orderIds,
        status: 'cancelled',
        reason: 'Payment dialog cancelled by user',
      })
      .catch(() => {});
    onClose();
  };

  const handlePaySubmit = async (e, outcome = 'success') => {
    if (e) e.preventDefault();
    setProcessing(true);
    try {
      const res = await api.post('/payments/demo-checkout', {
        razorpay_order_id: session.razorpayOrderId,
        orderIds: session.orderIds,
        channel,
        outcome,
      });
      if (dialogRef.current?.open) {
        dialogRef.current.returnValue = '';
        dialogRef.current.close();
      }
      onSuccess(res.data.data);
    } catch (err) {
      if (dialogRef.current?.open) {
        dialogRef.current.returnValue = '';
        dialogRef.current.close();
      }
      onFailure(
        err.message || 'Payment simulation failed.',
        outcome === 'cancelled' ? 'cancelled' : 'failed'
      );
    } finally {
      setProcessing(false);
    }
  };

  const amountRupees = (session.amountPaise || 0) / 100;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rzp-demo-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className="w-full max-w-md rounded-3xl border border-earth-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex items-center justify-between bg-farm-800 px-6 py-4 text-white">
        <div>
          <span className="inline-block rounded bg-harvest-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-stone-950">
            {t('payment.demoBadge')}
          </span>
          <h1 id="rzp-demo-title" className="mt-1 font-display text-lg font-bold">
            {t('payment.payAmount', { amount: formatPrice(amountRupees) })}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label={t('common.close')}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={(e) => handlePaySubmit(e, 'success')} className="space-y-5 p-6">
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          {t('payment.demoNotice')}
        </p>

        {/* Channel Switcher */}
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('payment.channelAria')}>
          {[
            { id: 'upi', label: t('payment.upi'), icon: Smartphone },
            { id: 'card', label: t('payment.card'), icon: CreditCard },
            { id: 'netbanking', label: t('payment.netbanking'), icon: Building2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = channel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setChannel(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-xs font-bold transition ${
                  active
                    ? 'border-farm-600 bg-farm-50 text-farm-900'
                    : 'border-stone-200 bg-white text-stone-600 hover:border-farm-300'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {channel === 'upi' && (
          <div>
            <label htmlFor="rzp-upi" className="mb-1 block text-xs font-semibold text-stone-700">
              {t('payment.upiIdLabel')}
            </label>
            <input
              id="rzp-upi"
              type="text"
              required
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
              placeholder="success@razorpay"
            />
          </div>
        )}

        {channel === 'card' && (
          <div className="space-y-3">
            <div>
              <label htmlFor="cc-number" className="mb-1 block text-xs font-semibold text-stone-700">
                {t('payment.cardNumberLabel')}
              </label>
              <input
                id="cc-number"
                name="cc-number"
                type="text"
                autoComplete="cc-number"
                inputMode="numeric"
                maxLength={19}
                pattern="[\d ]{13,19}"
                required
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cc-name" className="mb-1 block text-xs font-semibold text-stone-700">
                {t('payment.nameOnCardLabel')}
              </label>
              <input
                id="cc-name"
                name="cc-name"
                type="text"
                autoComplete="cc-name"
                required
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cc-exp" className="mb-0.5 block text-xs font-semibold text-stone-700">
                  {t('payment.expiryDateLabel')}
                </label>
                <span id="cc-exp-hint" className="mb-1 block text-[11px] text-stone-500">
                  {t('payment.expiryFormatHint')}
                </span>
                <input
                  id="cc-exp"
                  name="cc-exp"
                  type="text"
                  autoComplete="cc-exp"
                  aria-describedby="cc-exp-hint"
                  maxLength={5}
                  required
                  value={cardExp}
                  onChange={(e) => setCardExp(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cc-csc" className="mb-0.5 block text-xs font-semibold text-stone-700">
                  {t('payment.cvvLabel')}
                </label>
                <span className="mb-1 block text-[11px] text-stone-500">{t('payment.digitsHint')}</span>
                <input
                  id="cc-csc"
                  name="cc-csc"
                  type="text"
                  autoComplete="cc-csc"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="[0-9]{3,4}"
                  required
                  value={cardCsc}
                  onChange={(e) => setCardCsc(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {channel === 'netbanking' && (
          <div>
            <label htmlFor="rzp-bank" className="mb-1 block text-xs font-semibold text-stone-700">
              {t('payment.selectBankLabel')}
            </label>
            <select
              id="rzp-bank"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm"
            >
              <option value="HDFC Bank">HDFC Bank</option>
              <option value="State Bank of India">State Bank of India</option>
              <option value="ICICI Bank">ICICI Bank</option>
              <option value="Axis Bank">Axis Bank</option>
            </select>
          </div>
        )}

        <div className="space-y-2.5 pt-2">
          <button
            type="submit"
            disabled={processing}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>
              {processing ? t('payment.processing') : t('payment.payAmount', { amount: formatPrice(amountRupees) })}
            </span>
          </button>

          <button
            type="button"
            disabled={processing}
            onClick={() => handlePaySubmit(null, 'failed')}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('payment.simulateFailed')}</span>
          </button>
        </div>

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-stone-500">
          <ShieldCheck className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
          {t('payment.hmacSecurityNote')}
        </p>
      </form>
    </dialog>
  );
}
