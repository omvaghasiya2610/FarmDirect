import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Calendar, Check, Copy, Download, Leaf, MapPin, QrCode, Tractor, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../utils/formatters';
import { buildTraceabilityPayload, computeBatchCode } from '../../utils/traceability';
import { localizeFarmName, localizeProduceName } from '../../i18n/localizeDomain';

/**
 * Accessible native <dialog> presenting harvest traceability metadata & QR code.
 * Props:
 *   item: {
 *     productId, productName, farmerId, farmName, locationText,
 *     harvestDate, isOrganic, batchCode, orderNumber
 *   } | null
 *   onClose: () => void
 */
export default function TraceabilityQrModal({ item, onClose }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const batchCode = item
    ? item.batchCode ||
      computeBatchCode({
        productId: item.productId,
        farmerId: item.farmerId,
        harvestDate: item.harvestDate,
      })
    : '';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (item) {
      if (!dialog.open) {
        dialog.showModal();
      }
      requestAnimationFrame(() => closeBtnRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [item]);

  useEffect(() => {
    if (!item) {
      setQrDataUrl('');
      setCopied(false);
      return undefined;
    }

    let active = true;
    const payload = buildTraceabilityPayload({
      batchCode,
      productId: item.productId,
      productName: item.productName,
      farmName: item.farmName,
      locationText: item.locationText,
      harvestDate: item.harvestDate,
      isOrganic: item.isOrganic,
      orderNumber: item.orderNumber,
    });

    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: {
        dark: '#1c3e1b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [item, batchCode]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
      dialog.returnValue = '';
    }
    onClose?.();
  };

  // Fallback for browsers without closedby="any" support
  const handleBackdropClick = (e) => {
    const dialog = dialogRef.current;
    if (e.target === dialog && !('closedBy' in HTMLDialogElement.prototype)) {
      handleClose();
    }
  };

  const handleCopyBatch = async () => {
    try {
      await navigator.clipboard.writeText(batchCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="traceability-dialog-title"
      onClose={handleClose}
      onClick={handleBackdropClick}
      className="w-full max-w-md rounded-3xl border border-earth-200 bg-white p-0 shadow-2xl"
    >
      {item && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-3 border-b border-earth-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-farm-100 text-farm-700">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-farm-700">
                  {t('qr.kicker')}
                </p>
                <h1
                  id="traceability-dialog-title"
                  className="font-display text-lg font-extrabold text-stone-900"
                >
                  {localizeProduceName(item.productName) || t('qr.defaultTitle')}
                </h1>
              </div>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              autoFocus
              aria-label="Close traceability modal"
              onClick={handleClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-earth-100 hover:text-stone-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center">
            <div className="rounded-2xl border border-earth-200 bg-white p-3 shadow-sm">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Harvest traceability QR code for batch ${batchCode}`}
                  className="h-48 w-48 rounded-lg object-contain"
                />
              ) : (
                <div className="flex h-48 w-48 items-center justify-center rounded-lg bg-earth-50 text-xs text-stone-500">
                  {t('qr.generating')}
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-xl border border-farm-200 bg-farm-50 px-3 py-1.5">
              <span className="font-mono text-xs font-bold text-farm-900">
                {batchCode}
              </span>
              <button
                type="button"
                onClick={handleCopyBatch}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-farm-800 shadow-sm hover:bg-farm-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {t('qr.copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {t('qr.copy')}
                  </>
                )}
              </button>
            </div>
          </div>

          <dl className="mt-5 space-y-2.5 rounded-2xl border border-earth-100 bg-earth-50/70 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-stone-500">
                <Tractor className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                {t('qr.partnerFarm')}
              </dt>
              <dd className="font-bold text-stone-900">
                {localizeFarmName(item.farmName) || t('qr.partnerFarm')}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-stone-500">
                <MapPin className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                {t('qr.farmLocation')}
              </dt>
              <dd className="font-semibold text-stone-800">
                {item.locationText || 'India'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-stone-500">
                <Calendar className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                {t('qr.harvestDate')}
              </dt>
              <dd className="font-semibold text-stone-800">
                {item.harvestDate ? formatDate(item.harvestDate) : t('domain.freshness.fresh')}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-stone-500">
                <Leaf className="h-3.5 w-3.5 text-farm-600" aria-hidden="true" />
                {t('qr.cultivation')}
              </dt>
              <dd>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    item.isOrganic
                      ? 'bg-farm-100 text-farm-800'
                      : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {item.isOrganic ? t('common.organicCertified') : t('common.conventionalFresh')}
                </span>
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`FarmDirect-QR-${batchCode}.png`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-farm-300 bg-farm-50 px-4 py-2 text-xs font-bold text-farm-800 hover:bg-farm-100"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('qr.savePng')}
              </a>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[40px] items-center rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700"
            >
              {t('common.done')}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
