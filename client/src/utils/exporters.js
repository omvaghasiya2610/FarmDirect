import { formatDate, formatPrice } from './formatters';
import { computeBatchCode } from './traceability';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export function downloadCsvFile(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadOrderInvoiceHtml(order) {
  if (!order) return;

  const farmName =
    order.farmerProfile?.farmName || order.farmerId?.name || 'FarmDirect Partner Farm';
  const farmLoc = [
    order.farmerProfile?.location?.district,
    order.farmerProfile?.location?.state,
  ]
    .filter(Boolean)
    .join(', ');
  const commissionPercent = order.totals?.platformCommissionPercent ?? 5;
  const commissionAmt = order.totals?.platformCommissionAmount ?? 0;
  const farmerPayout = order.totals?.farmerPayoutAmount ?? 0;

  const rowsHtml = (order.items || [])
    .map((item) => {
      const batch =
        item.batchCode ||
        computeBatchCode({
          productId: item.productId,
          farmerId: order.farmerId?._id || order.farmerId,
          harvestDate: item.harvestDate || order.createdAt,
        });
      const harvestInfo = item.harvestDate
        ? `Harvested ${formatDate(item.harvestDate)}`
        : 'Fresh lot';
      const organicTag = item.isOrganic ? 'Organic' : 'Conventional';

      return `
        <tr>
          <td>
            <strong>${escapeHtml(item.name)}</strong><br/>
            <span class="meta">Batch: <code>${escapeHtml(batch)}</code> &bull; ${escapeHtml(organicTag)} &bull; ${escapeHtml(harvestInfo)}</span>
          </td>
          <td class="num">${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td>
          <td class="num">${escapeHtml(formatPrice(item.pricePerUnit))}</td>
          <td class="num">${item.discountPercent > 0 ? `-${escapeHtml(item.discountPercent)}%` : '—'}</td>
          <td class="num"><strong>${escapeHtml(formatPrice(item.subtotal))}</strong></td>
        </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>FarmDirect Invoice — ${escapeHtml(order.orderNumber)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1c1917; margin: 0; padding: 32px; background: #faf8f5; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; border: 1px solid #e5d6bc; border-radius: 18px; padding: 32px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2efe0; padding-bottom: 20px; gap: 16px; flex-wrap: wrap; }
    .brand { font-size: 22px; font-weight: 800; color: #2f682b; }
    .sub { color: #57534e; font-size: 13px; margin-top: 4px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #e2efe0; color: #1c3e1b; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin: 22px 0; font-size: 13px; line-height: 1.5; }
    .card { background: #faf8f5; border: 1px solid #efe5d5; border-radius: 12px; padding: 14px; }
    .card h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #78716c; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #57534e; background: #f3f8f2; padding: 10px 12px; border-bottom: 1px solid #d4ba91; }
    td { padding: 12px; border-bottom: 1px solid #f5f5f4; vertical-align: top; }
    th.num, td.num { text-align: right; white-space: nowrap; }
    .meta { font-size: 11px; color: #57534e; }
    code { background: #f3f8f2; padding: 1px 5px; border-radius: 4px; font-size: 11px; }
    .summary { margin-left: auto; max-width: 340px; margin-top: 20px; font-size: 13px; }
    .summary-row { display: flex; justify-content: space-between; padding: 5px 0; color: #44403c; }
    .summary-total { border-top: 2px solid #e5d6bc; margin-top: 8px; padding-top: 10px; font-size: 16px; font-weight: 800; color: #1c3e1b; }
    .note { margin-top: 22px; background: #fef9c3; border: 1px solid #fde68a; border-radius: 10px; padding: 12px 14px; font-size: 12px; color: #713f12; }
    @media print { body { padding: 0; background: #fff; } .sheet { border: 0; padding: 0; } }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="top">
      <div>
        <div class="brand">FarmDirect Marketplace</div>
        <div class="sub">Direct Farmer-to-Customer &amp; Restaurant Supply Receipt</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:18px;font-weight:800;">${escapeHtml(order.orderNumber)}</div>
        <div class="sub">Issued: ${escapeHtml(formatDate(order.createdAt))}</div>
        <span class="badge">${escapeHtml(order.status)}</span>
      </div>
    </header>

    <section class="grid">
      <div class="card">
        <h3>Sold Directly By</h3>
        <strong>${escapeHtml(farmName)}</strong><br/>
        ${farmLoc ? `${escapeHtml(farmLoc)}<br/>` : ''}
        ${order.farmerId?.phone ? `Phone: ${escapeHtml(order.farmerId.phone)}` : ''}
      </div>
      <div class="card">
        <h3>Deliver To</h3>
        <strong>${escapeHtml(order.customerId?.businessName || order.customerId?.name || 'Buyer')}</strong><br/>
        ${escapeHtml(order.deliveryAddress?.street)}, ${escapeHtml(order.deliveryAddress?.city)}<br/>
        ${escapeHtml(order.deliveryAddress?.state)} – ${escapeHtml(order.deliveryAddress?.pincode)}<br/>
        Slot: ${escapeHtml(formatDate(order.deliverySlot?.date))} (${escapeHtml(order.deliverySlot?.timeSlot)})
      </div>
      <div class="card">
        <h3>Payment Details</h3>
        Method: <strong style="text-transform:uppercase">${escapeHtml(order.payment?.method)}</strong><br/>
        Status: <strong style="text-transform:uppercase">${escapeHtml(order.payment?.status)}</strong><br/>
        ${order.payment?.razorpayPaymentId ? `Txn ID: <code>${escapeHtml(order.payment.razorpayPaymentId)}</code><br/>` : ''}
        ${order.payment?.method === 'razorpay' ? 'Gateway Mode: Razorpay Test Mode (Simulated)' : 'Cash on Delivery'}
      </div>
    </section>

    <table>
      <thead>
        <tr>
          <th>Produce &amp; Harvest Traceability</th>
          <th class="num">Qty</th>
          <th class="num">Rate</th>
          <th class="num">Bulk Discount</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="summary">
      <div class="summary-row"><span>Items Subtotal</span><span>${escapeHtml(formatPrice(order.totals?.itemsTotal))}</span></div>
      ${order.totals?.discountTotal > 0 ? `<div class="summary-row" style="color:#2f682b"><span>Bulk Tier Discount</span><span>−${escapeHtml(formatPrice(order.totals.discountTotal))}</span></div>` : ''}
      <div class="summary-row"><span>Farm Delivery Fee</span><span>${order.totals?.deliveryFee === 0 ? 'FREE' : escapeHtml(formatPrice(order.totals?.deliveryFee))}</span></div>
      <div class="summary-row summary-total"><span>Grand Total</span><span>${escapeHtml(formatPrice(order.totals?.grandTotal))}</span></div>
    </div>

    <div class="note">
      <strong>Fair-Trade Transparency Note:</strong> FarmDirect applies a flat ${escapeHtml(commissionPercent)}% marketplace fee (${escapeHtml(formatPrice(commissionAmt))}), recording <strong>${escapeHtml(formatPrice(farmerPayout))}</strong> net farmer payable directly to ${escapeHtml(farmName)} (settlement tracked on ledger; no external bank payout executed in Test Mode).
    </div>
  </main>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `FarmDirect-Receipt-${order.orderNumber || 'order'}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
