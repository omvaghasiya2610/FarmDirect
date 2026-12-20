import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Image as ImageIcon,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher';
import { SUPPORTED_LANGUAGES } from '../../i18n/translations';
import {
  localizeHarvestStatus,
  localizeProduceName,
  localizeRescueReason,
  localizeUnit,
} from '../../i18n/localizeDomain';
import { PRODUCE_IMAGE_PRESETS } from '../../utils/formatters';
import { parseVoiceListingTranscript } from '../../utils/voiceListingParser';

const todayInputDate = () => new Date().toISOString().split('T')[0];

const offsetInputDate = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

const EMPTY_FORM = {
  listingType: 'ready',
  name: '',
  category: 'vegetables',
  pricePerUnit: '',
  unit: 'kg',
  availableStock: '',
  minOrderQty: '1',
  harvestDate: todayInputDate(),
  expectedHarvestDate: offsetInputDate(10),
  reservationDepositPercent: '25',
  harvestStatus: 'scheduled',
  originalPrice: '',
  rescueDiscountPercent: '45',
  rescueDurationHours: '24',
  rescueReason: 'imperfect_shape',
  isOrganic: false,
  description: '',
  imageUrl: '',
  bulkDiscounts: [],
};

export default function ProductFormModal({
  isOpen,
  initialProduct,
  onClose,
  onSave,
}) {
  const { t, i18n } = useTranslation();
  const dialogRef = useRef(null);
  const firstInputRef = useRef(null);
  const recognitionRef = useRef(null);

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState('');

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  const speechSupported = Boolean(SpeechRecognitionCtor);

  const stopVoiceCapture = () => {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // Ignore already stopped instances
    }
    recognitionRef.current = null;
    setListening(false);
  };

  useEffect(() => {
    if (initialProduct) {
      setForm({
        listingType: initialProduct.listingType || 'ready',
        name: initialProduct.name || '',
        category: initialProduct.category || 'vegetables',
        pricePerUnit: String(initialProduct.pricePerUnit ?? ''),
        unit: initialProduct.unit || 'kg',
        availableStock: String(initialProduct.availableStock ?? ''),
        minOrderQty: String(initialProduct.minOrderQty ?? 1),
        harvestDate: initialProduct.harvestDate
          ? new Date(initialProduct.harvestDate).toISOString().split('T')[0]
          : todayInputDate(),
        expectedHarvestDate: initialProduct.expectedHarvestDate
          ? new Date(initialProduct.expectedHarvestDate).toISOString().split('T')[0]
          : offsetInputDate(10),
        reservationDepositPercent: String(
          initialProduct.reservationDepositPercent ?? 25
        ),
        harvestStatus: initialProduct.harvestStatus || 'scheduled',
        originalPrice: initialProduct.originalPrice
          ? String(initialProduct.originalPrice)
          : '',
        rescueDiscountPercent: String(
          initialProduct.rescueDiscountPercent || 45
        ),
        rescueDurationHours: '24',
        rescueReason: initialProduct.rescueReason || 'imperfect_shape',
        isOrganic: Boolean(initialProduct.isOrganic),
        description: initialProduct.description || '',
        imageUrl: initialProduct.images?.[0] || '',
        bulkDiscounts: (initialProduct.bulkDiscounts || []).map((t) => ({
          minQty: String(t.minQty),
          discountPercent: String(t.discountPercent),
        })),
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        harvestDate: todayInputDate(),
        expectedHarvestDate: offsetInputDate(10),
      });
    }
    setErrorMsg('');
    setVoiceTranscript('');
    setVoiceFeedback('');
    stopVoiceCapture();
  }, [initialProduct, isOpen]);

  useEffect(() => {
    return () => {
      stopVoiceCapture();
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      firstInputRef.current?.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleDialogClose = () => {
    stopVoiceCapture();
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  };

  const applyVoiceTranscript = (spokenText) => {
    const parsed = parseVoiceListingTranscript(spokenText);
    setVoiceTranscript(spokenText);
    if (parsed.matchedFields.length === 0) {
      setVoiceFeedback(t('listing.voiceNoMatch'));
      return;
    }
    setForm((prev) => ({
      ...prev,
      ...parsed.values,
    }));
    setVoiceFeedback(
      t('listing.voiceApplied', {
        fields: parsed.matchedFields.join(', '),
      })
    );
  };

  const handleToggleVoice = () => {
    if (!SpeechRecognitionCtor) return;

    if (listening) {
      stopVoiceCapture();
      return;
    }

    setVoiceFeedback('');
    const langMeta =
      SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) ||
      SUPPORTED_LANGUAGES[0];

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = langMeta.speechLocale;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const spokenText = event.results?.[0]?.[0]?.transcript || '';
      if (spokenText) {
        applyVoiceTranscript(spokenText);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      recognitionRef.current = null;
      if (event.error !== 'aborted') {
        setVoiceFeedback(
          event.error === 'not-allowed'
            ? t('listing.voiceMicDenied')
            : t('listing.voiceSpeechError')
        );
      }
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      stopVoiceCapture();
    }
  };

  const addDiscountTier = () => {
    setForm((prev) => ({
      ...prev,
      bulkDiscounts: [...prev.bulkDiscounts, { minQty: '', discountPercent: '' }],
    }));
  };

  const updateTier = (index, key, value) => {
    setForm((prev) => ({
      ...prev,
      bulkDiscounts: prev.bulkDiscounts.map((tier, idx) =>
        idx === index ? { ...tier, [key]: value } : tier
      ),
    }));
  };

  const removeTier = (index) => {
    setForm((prev) => ({
      ...prev,
      bulkDiscounts: prev.bulkDiscounts.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const parsedTiers = form.bulkDiscounts
      .filter((t) => t.minQty !== '' && t.discountPercent !== '')
      .map((t) => ({
        minQty: Number(t.minQty),
        discountPercent: Number(t.discountPercent),
      }));

    const payload = {
      listingType: form.listingType,
      name: form.name.trim(),
      category: form.category,
      pricePerUnit: Number(form.pricePerUnit),
      unit: form.unit,
      availableStock: Number(form.availableStock),
      minOrderQty: Number(form.minOrderQty) || 1,
      harvestDate:
        form.listingType === 'pre_harvest'
          ? form.expectedHarvestDate
          : form.harvestDate,
      isOrganic: form.isOrganic,
      description: form.description.trim(),
      images: form.imageUrl.trim() ? [form.imageUrl.trim()] : [],
      bulkDiscounts: parsedTiers,
    };

    if (form.listingType === 'pre_harvest') {
      payload.expectedHarvestDate = form.expectedHarvestDate;
      payload.reservationDepositPercent =
        Number(form.reservationDepositPercent) || 25;
      payload.harvestStatus = form.harvestStatus || 'scheduled';
    }

    if (form.listingType === 'flash_rescue') {
      payload.originalPrice = Number(form.originalPrice);
      payload.rescueDiscountPercent =
        Number(form.rescueDiscountPercent) || 40;
      payload.rescueDurationHours =
        Number(form.rescueDurationHours) || 24;
      payload.rescueReason = form.rescueReason || 'imperfect_shape';
    }

    setSubmitting(true);
    try {
      await onSave(payload, initialProduct?._id || null);
      handleDialogClose();
    } catch (err) {
      setErrorMsg(err.message || 'Could not save product.');
    } finally {
      setSubmitting(false);
    }
  };

  const presets = PRODUCE_IMAGE_PRESETS[form.category] || [];

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="product-modal-title"
      onClose={handleDialogClose}
      className="w-full max-w-2xl rounded-3xl border border-earth-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-earth-100 px-6 py-4">
        <h1
          id="product-modal-title"
          className="font-display text-xl font-bold text-stone-900"
        >
          {initialProduct ? t('farmer.editModalTitle') : t('farmer.addModalTitle')}
        </h1>
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />
          <button
            type="button"
            onClick={handleDialogClose}
            aria-label={t('common.close')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 p-6">
        {/* Voice-Assisted Listing Panel */}
        <div className="rounded-2xl border border-farm-200 bg-farm-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-farm-900">
                <Sparkles className="h-4 w-4 text-harvest-600" aria-hidden="true" />
                <span>{t('listing.voiceTitle')}</span>
              </h2>
              <p className="mt-0.5 text-xs text-stone-600">
                {t('listing.voiceHelper')}
              </p>
            </div>

            {speechSupported && (
              <button
                type="button"
                aria-pressed={listening}
                onClick={handleToggleVoice}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition ${
                  listening
                    ? 'animate-pulse bg-red-600 text-white hover:bg-red-700'
                    : 'bg-farm-600 text-white hover:bg-farm-700'
                }`}
              >
                {listening ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {listening ? t('listing.voiceListening') : t('listing.voiceStart')}
                </span>
              </button>
            )}
          </div>

          {!speechSupported && (
            <p className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{t('listing.voiceUnsupported')}</span>
            </p>
          )}

          {(voiceTranscript || voiceFeedback) && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 rounded-xl border border-farm-200 bg-white px-3 py-2 text-xs text-stone-700"
            >
              {voiceTranscript && (
                <p>
                  <strong className="text-stone-900">{t('listing.voiceCaptured')}</strong>{' '}
                  &ldquo;{voiceTranscript}&rdquo;
                </p>
              )}
              {voiceFeedback && (
                <p className="mt-0.5 font-semibold text-farm-800">{voiceFeedback}</p>
              )}
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMsg}
          </div>
        )}

        <fieldset className="rounded-2xl border border-earth-200 bg-earth-50/60 p-4">
          <legend className="px-1 text-xs font-bold uppercase tracking-wider text-stone-700">
            {t('listing.listingTypeLabel')}
          </legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-3">
            {[
              { value: 'ready', label: t('listing.listingTypes.ready') },
              { value: 'pre_harvest', label: t('listing.listingTypes.pre_harvest') },
              { value: 'flash_rescue', label: t('listing.listingTypes.flash_rescue') },
            ].map((opt) => (
              <label
                key={opt.value}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
                  form.listingType === opt.value
                    ? 'border-farm-600 bg-farm-50 text-farm-900'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-farm-300'
                }`}
              >
                <input
                  type="radio"
                  name="listingType"
                  value={opt.value}
                  checked={form.listingType === opt.value}
                  onChange={(e) =>
                    setForm({ ...form, listingType: e.target.value })
                  }
                  className="h-4 w-4 accent-farm-600"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          {form.listingType === 'pre_harvest' && (
            <div className="mt-3 grid gap-3 border-t border-earth-200 pt-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="prod-exp-harvest"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.expectedHarvestDate')} *
                </label>
                <input
                  id="prod-exp-harvest"
                  type="date"
                  required
                  value={form.expectedHarvestDate}
                  onChange={(e) =>
                    setForm({ ...form, expectedHarvestDate: e.target.value })
                  }
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="prod-deposit-pct"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.depositPercent')} *
                </label>
                <input
                  id="prod-deposit-pct"
                  type="number"
                  min="10"
                  max="100"
                  required
                  value={form.reservationDepositPercent}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      reservationDepositPercent: e.target.value,
                    })
                  }
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="prod-harvest-status"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.harvestStatus')}
                </label>
                <select
                  id="prod-harvest-status"
                  value={form.harvestStatus}
                  onChange={(e) =>
                    setForm({ ...form, harvestStatus: e.target.value })
                  }
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="scheduled">{localizeHarvestStatus('scheduled')}</option>
                  <option value="harvesting">{localizeHarvestStatus('harvesting')}</option>
                  <option value="ready_to_ship">{localizeHarvestStatus('ready_to_ship')}</option>
                </select>
              </div>
            </div>
          )}

          {form.listingType === 'flash_rescue' && (
            <div className="mt-3 grid gap-3 border-t border-earth-200 pt-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="prod-orig-price"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.originalPrice')} *
                </label>
                <input
                  id="prod-orig-price"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={form.originalPrice}
                  onChange={(e) => {
                    const orig = e.target.value;
                    const disc = Number(form.rescueDiscountPercent) || 40;
                    const discounted =
                      Number(orig) > 0
                        ? String(
                            Math.round(Number(orig) * (1 - disc / 100) * 100) /
                              100
                          )
                        : form.pricePerUnit;
                    setForm({
                      ...form,
                      originalPrice: orig,
                      pricePerUnit: discounted,
                    });
                  }}
                  placeholder="60"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="prod-rescue-disc"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.rescueDiscount')} *
                </label>
                <input
                  id="prod-rescue-disc"
                  type="number"
                  min="1"
                  max="90"
                  required
                  value={form.rescueDiscountPercent}
                  onChange={(e) => {
                    const discStr = e.target.value;
                    const disc = Number(discStr);
                    const orig = Number(form.originalPrice);
                    const discounted =
                      orig > 0 && disc > 0 && disc <= 90
                        ? String(
                            Math.round(orig * (1 - disc / 100) * 100) / 100
                          )
                        : form.pricePerUnit;
                    setForm({
                      ...form,
                      rescueDiscountPercent: discStr,
                      pricePerUnit: discounted,
                    });
                  }}
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="prod-rescue-hours"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.rescueDurationHours')} *
                </label>
                <input
                  id="prod-rescue-hours"
                  type="number"
                  min="1"
                  max="168"
                  required
                  value={form.rescueDurationHours}
                  onChange={(e) =>
                    setForm({ ...form, rescueDurationHours: e.target.value })
                  }
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="prod-rescue-reason"
                  className="mb-1 block text-xs font-semibold text-stone-800"
                >
                  {t('listing.rescueReason')} *
                </label>
                <select
                  id="prod-rescue-reason"
                  value={form.rescueReason}
                  onChange={(e) =>
                    setForm({ ...form, rescueReason: e.target.value })
                  }
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="imperfect_shape">{localizeRescueReason('imperfect_shape')}</option>
                  <option value="surplus_harvest">{localizeRescueReason('surplus_harvest')}</option>
                  <option value="near_expiry">{localizeRescueReason('near_expiry')}</option>
                </select>
              </div>
            </div>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="prod-name"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.produceName')} <span className="text-red-600">*</span>
            </label>
            <input
              ref={firstInputRef}
              id="prod-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              placeholder={t('listing.producePlaceholder')}
            />
          </div>

          <div>
            <label
              htmlFor="prod-category"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.category')} <span className="text-red-600">*</span>
            </label>
            <select
              id="prod-category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5"
            >
              <option value="vegetables">{t('listing.categories.vegetables')}</option>
              <option value="fruits">{t('listing.categories.fruits')}</option>
              <option value="grains">{t('listing.categories.grains')}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="prod-harvest"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.harvestDate')} <span className="text-red-600">*</span>
            </label>
            <input
              id="prod-harvest"
              type="date"
              required
              value={form.harvestDate}
              onChange={(e) => setForm({ ...form, harvestDate: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
            />
          </div>

          <div>
            <label
              htmlFor="prod-price"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.pricePerUnit')} <span className="text-red-600">*</span>
            </label>
            <input
              id="prod-price"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={form.pricePerUnit}
              onChange={(e) => setForm({ ...form, pricePerUnit: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              placeholder="45"
            />
          </div>

          <div>
            <label
              htmlFor="prod-unit"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.unit')} <span className="text-red-600">*</span>
            </label>
            <select
              id="prod-unit"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5"
            >
              <option value="kg">{t('listing.units.kg')}</option>
              <option value="quintal">{t('listing.units.quintal')}</option>
              <option value="dozen">{t('listing.units.dozen')}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="prod-stock"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.availableStock')} <span className="text-red-600">*</span>
            </label>
            <input
              id="prod-stock"
              type="number"
              min="0"
              step="1"
              required
              value={form.availableStock}
              onChange={(e) =>
                setForm({ ...form, availableStock: e.target.value })
              }
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              placeholder="150"
            />
          </div>

          <div>
            <label
              htmlFor="prod-minqty"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.minOrderQty')}
            </label>
            <input
              id="prod-minqty"
              type="number"
              min="1"
              step="1"
              required
              value={form.minOrderQty}
              onChange={(e) => setForm({ ...form, minOrderQty: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="prod-img"
              className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-stone-800"
            >
              <ImageIcon className="h-4 w-4 text-farm-600" aria-hidden="true" />
              {t('listing.imageUrl')}
            </label>
            <input
              id="prod-img"
              type="url"
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              placeholder="https://images.unsplash.com/..."
            />
            {presets.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setForm({ ...form, imageUrl: preset.url })}
                    className="rounded-lg border border-earth-200 bg-earth-50 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-farm-400 hover:bg-farm-50"
                  >
                    {localizeProduceName(preset.label)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-stone-800">
              <input
                type="checkbox"
                checked={form.isOrganic}
                onChange={(e) =>
                  setForm({ ...form, isOrganic: e.target.checked })
                }
                className="h-5 w-5 rounded accent-farm-600"
              />
              <span>{t('listing.organicLabel')}</span>
            </label>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="prod-desc"
              className="mb-1 block text-sm font-semibold text-stone-800"
            >
              {t('listing.description')}
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
              placeholder={t('listing.descriptionPlaceholder')}
            />
          </div>
        </div>

        {/* Tiered Bulk Discounts Builder */}
        <div className="rounded-2xl border border-earth-200 bg-earth-50/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                {t('listing.bulkTitle')}
              </h2>
              <p className="text-xs text-stone-500">
                {t('listing.bulkSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={addDiscountTier}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-farm-300 bg-white px-3 py-1.5 text-xs font-bold text-farm-700 hover:bg-farm-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t('listing.addTier')}
            </button>
          </div>

          {form.bulkDiscounts.length > 0 && (
            <div className="mt-3 space-y-2">
              {form.bulkDiscounts.map((tier, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    required
                    aria-label={t('listing.minQtyPlaceholder', {
                      unit: localizeUnit(form.unit),
                    })}
                    value={tier.minQty}
                    onChange={(e) => updateTier(index, 'minQty', e.target.value)}
                    placeholder={t('listing.minQtyPlaceholder', {
                      unit: localizeUnit(form.unit),
                    })}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    min="1"
                    max="90"
                    required
                    aria-label={t('listing.discountPctPlaceholder')}
                    value={tier.discountPercent}
                    onChange={(e) =>
                      updateTier(index, 'discountPercent', e.target.value)
                    }
                    placeholder={t('listing.discountPctPlaceholder')}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => removeTier(index)}
                    aria-label={t('common.remove')}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-earth-100 pt-4">
          <button
            type="button"
            onClick={handleDialogClose}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            {t('farmer.cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] rounded-xl bg-farm-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-farm-700 disabled:opacity-60"
          >
            {submitting
              ? t('farmer.saving')
              : initialProduct
              ? t('farmer.saveChanges')
              : t('farmer.publishProduct')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
