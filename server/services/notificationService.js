import { Notification } from '../models/index.js';
import { getWhatsAppProvider } from './whatsappProvider.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatRupees = (val) => `₹${Number(val || 0).toFixed(2)}`;

const formatDateShort = (date) =>
  new Date(date).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/**
 * Sends a WhatsApp message with deduplication, retries, and MongoDB audit logging.
 * Guaranteed never to throw so failures cannot break order creation or verified payments.
 */
export async function sendWhatsAppNotification({
  recipientId,
  orderId = undefined,
  bulkRequestId = undefined,
  phone,
  sandboxJoined = false,
  eventType,
  notificationType = '',
  eventKey = undefined,
  templateName = '',
  messageBody,
  maxRetries = 3,
}) {
  const effectiveType = notificationType || templateName || eventType;

  // Prevent duplicate notifications for the same milestone/event when already sent or in-flight
  if (eventKey) {
    try {
      const existing = await Notification.findOne({
        eventKey,
        status: { $in: ['sent', 'pending'] },
      });
      if (existing) {
        return existing;
      }
    } catch (lookupErr) {
      console.error('Duplicate notification lookup failed:', lookupErr.message);
    }
  }

  let notificationDoc;
  try {
    notificationDoc = await Notification.create({
      recipientId,
      orderId,
      bulkRequestId,
      phone: phone || '',
      channel: 'whatsapp',
      eventType,
      notificationType: effectiveType,
      eventKey,
      templateName: templateName || effectiveType,
      messageBody,
      status: 'pending',
      retryCount: 0,
      maxRetries,
    });
  } catch (dbErr) {
    console.error('Failed to create Notification record:', dbErr.message);
    return null;
  }

  return attemptNotificationDelivery(notificationDoc, { sandboxJoined });
}

/**
 * Executes delivery attempts with backoff retry and updates the Notification log.
 */
export async function attemptNotificationDelivery(
  notificationDoc,
  { sandboxJoined = false } = {}
) {
  const provider = getWhatsAppProvider();
  const baseDelayMs =
    Number(process.env.WHATSAPP_RETRY_DELAY_MS) ||
    (process.env.NODE_ENV === 'test' ? 5 : 250);

  const maxAttempts = notificationDoc.maxRetries || 3;
  let lastError = '';
  let lastDisabled = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      notificationDoc.retryCount = attempt - 1;
      notificationDoc.lastAttemptAt = new Date();

      const result = await provider.sendMessage({
        to: notificationDoc.phone,
        body: notificationDoc.messageBody,
        sandboxJoined,
      });

      if (result?.success) {
        notificationDoc.status = 'sent';
        notificationDoc.providerMessageId = result.providerMessageId || '';
        notificationDoc.deliveryStatus = result.deliveryStatus || 'sent';
        notificationDoc.isSimulated = Boolean(result.simulated);
        notificationDoc.errorMessage = '';
        notificationDoc.sentAt = new Date();
        await notificationDoc.save();
        return notificationDoc;
      }

      lastError = result?.error || 'WhatsApp provider returned failure';
      lastDisabled = Boolean(result?.disabled);

      if (result?.nonRetryable || lastDisabled) {
        notificationDoc.retryCount = lastDisabled ? 0 : attempt;
        break;
      }
    } catch (err) {
      lastError = err?.message || 'Unexpected WhatsApp dispatch error';
      if (attempt === maxAttempts) {
        notificationDoc.retryCount = maxAttempts;
      }
    }

    if (attempt < maxAttempts) {
      await wait(baseDelayMs * attempt);
    }
  }

  try {
    notificationDoc.status = lastDisabled ? 'disabled' : 'failed';
    notificationDoc.deliveryStatus = lastDisabled ? 'disabled' : 'failed';
    notificationDoc.errorMessage = lastError;
    notificationDoc.lastAttemptAt = new Date();
    await notificationDoc.save();
  } catch (saveErr) {
    console.error('Failed updating Notification failure state:', saveErr.message);
  }

  return notificationDoc;
}

/**
 * 1. Dispatches WhatsApp notifications to buyer and farmer when an order is placed.
 */
export async function notifyOrderPlaced({
  order,
  customer,
  farmer,
  farmName = 'FarmDirect Grower',
}) {
  try {
    const itemsSummary = (order.items || [])
      .map((i) => `• ${i.name}: ${i.quantity} ${i.unit} (${formatRupees(i.subtotal)})`)
      .join('\n');

    const slotStr = `${formatDateShort(order.deliverySlot?.date)} (${order.deliverySlot?.timeSlot})`;
    const isOnlinePending =
      order.payment?.method === 'razorpay' && order.payment?.status !== 'paid';

    const customerMessage = [
      isOnlinePending
        ? `🛒 *FarmDirect Order Placed*`
        : `🌱 *FarmDirect Order Confirmed*`,
      `Order: *${order.orderNumber}* from ${farmName}`,
      itemsSummary,
      `Total: *${formatRupees(order.totals?.grandTotal)}* (${order.payment?.method?.toUpperCase()}${isOnlinePending ? ' - Awaiting Test Payment' : ''})`,
      `Delivery Slot: ${slotStr}`,
      `Thank you for supporting local farmers directly!`,
    ].join('\n');

    const farmerMessage = [
      `🚜 *New FarmDirect Order Alert!*`,
      `Order: *${order.orderNumber}*`,
      `Buyer: ${customer?.businessName || customer?.name || 'Customer'}`,
      itemsSummary,
      `Recorded Farmer Payable: *${formatRupees(order.totals?.farmerPayoutAmount)}* (after ${order.totals?.platformCommissionPercent ?? 5}% platform fee)`,
      `Scheduled Delivery: ${slotStr}`,
      `Please confirm and pack on your FarmDirect Orders page.`,
    ].join('\n');

    await Promise.allSettled([
      customer?._id &&
        sendWhatsAppNotification({
          recipientId: customer._id,
          orderId: order._id,
          phone: order.deliveryAddress?.phone || customer.phone,
          sandboxJoined: Boolean(customer.whatsappSandboxJoined),
          eventType: 'order_placed',
          notificationType: 'order_placed',
          eventKey: `order_placed:${order._id}:${customer._id}`,
          templateName: 'customer_order_placed',
          messageBody: customerMessage,
        }),
      farmer?._id &&
        sendWhatsAppNotification({
          recipientId: farmer._id,
          orderId: order._id,
          phone: farmer.phone,
          sandboxJoined: Boolean(farmer.whatsappSandboxJoined),
          eventType: 'order_placed',
          notificationType: 'order_placed',
          eventKey: `order_placed:${order._id}:${farmer._id}`,
          templateName: 'farmer_new_order',
          messageBody: farmerMessage,
        }),
    ]);
  } catch (err) {
    console.error('notifyOrderPlaced error (non-blocking):', err.message);
  }
}

/**
 * 2. Dispatches WhatsApp confirmation ONLY after backend payment signature verification succeeds.
 */
export async function notifyPaymentVerified({ order, customer, farmer }) {
  try {
    if (!order || order.payment?.status !== 'paid') return;

    const paymentId = order.payment?.razorpayPaymentId || 'N/A';
    const rzpOrderId = order.payment?.razorpayOrderId || 'N/A';
    const slotStr = `${formatDateShort(order.deliverySlot?.date)} (${order.deliverySlot?.timeSlot})`;

    const customerMessage = [
      `✅ *FarmDirect Payment Verified (Test Mode)*`,
      `Order: *${order.orderNumber}*`,
      `Amount Paid: *${formatRupees(order.totals?.grandTotal)}*`,
      `Razorpay Order ID: ${rzpOrderId}`,
      `Payment ID: ${paymentId}`,
      `Delivery Window: ${slotStr}`,
      `Note: Simulated payment in Razorpay Test Mode.`,
    ].join('\n');

    const tasks = [];
    if (customer?._id) {
      tasks.push(
        sendWhatsAppNotification({
          recipientId: customer._id,
          orderId: order._id,
          phone: order.deliveryAddress?.phone || customer.phone,
          sandboxJoined: Boolean(customer.whatsappSandboxJoined),
          eventType: 'payment_verified',
          notificationType: 'payment_verified',
          eventKey: `payment_verified:${order._id}:${customer._id}:${paymentId}`,
          templateName: 'payment_verified',
          messageBody: customerMessage,
        })
      );
    }

    if (farmer?._id) {
      const farmerMsg = [
        `💰 *Payment Verified (Test Mode) — ${order.orderNumber}*`,
        `Order Amount: ${formatRupees(order.totals?.grandTotal)}`,
        `Platform Commission (${order.totals?.platformCommissionPercent ?? 5}%): -${formatRupees(order.totals?.platformCommissionAmount)}`,
        `Recorded Farmer Payable (Pending): *${formatRupees(order.totals?.farmerPayoutAmount)}*`,
      ].join('\n');

      tasks.push(
        sendWhatsAppNotification({
          recipientId: farmer._id,
          orderId: order._id,
          phone: farmer.phone,
          sandboxJoined: Boolean(farmer.whatsappSandboxJoined),
          eventType: 'payment_verified',
          notificationType: 'payment_verified',
          eventKey: `payment_verified:${order._id}:${farmer._id}:${paymentId}`,
          templateName: 'farmer_payment_verified',
          messageBody: farmerMsg,
        })
      );
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('notifyPaymentVerified error (non-blocking):', err.message);
  }
}

/**
 * 6. Dispatches WhatsApp alert when a payment attempt fails.
 */
export async function notifyPaymentFailed({ order, customer, reason = 'Payment failed' }) {
  try {
    if (!order || !customer?._id) return;

    const rzpOrderId = order.payment?.razorpayOrderId || String(Date.now());
    const customerMessage = [
      `⚠️ *FarmDirect Payment Failed (Test Mode)*`,
      `Order: *${order.orderNumber}* (${formatRupees(order.totals?.grandTotal)})`,
      `Reason: ${reason}`,
      `Please open My Orders on FarmDirect and click "Pay Now" to retry your payment.`,
    ].join('\n');

    await sendWhatsAppNotification({
      recipientId: customer._id,
      orderId: order._id,
      phone: order.deliveryAddress?.phone || customer.phone,
      sandboxJoined: Boolean(customer.whatsappSandboxJoined),
      eventType: 'payment_failed',
      notificationType: 'payment_failed',
      eventKey: `payment_failed:${order._id}:${customer._id}:${rzpOrderId}`,
      templateName: 'payment_failed',
      messageBody: customerMessage,
    });
  } catch (err) {
    console.error('notifyPaymentFailed error (non-blocking):', err.message);
  }
}

const STATUS_TEMPLATE_MAP = {
  Confirmed: { type: 'order_confirmed', headline: '✅ *FarmDirect Order Confirmed*' },
  Packed: { type: 'order_packed', headline: '📦 *FarmDirect Order Packed*' },
  'Out for Delivery': {
    type: 'order_dispatched',
    headline: '🚚 *FarmDirect Order Dispatched*',
  },
  Delivered: { type: 'order_delivered', headline: '🌾 *FarmDirect Order Delivered*' },
  Cancelled: { type: 'order_cancelled', headline: '❌ *FarmDirect Order Cancelled*' },
};

/**
 * 3, 4, 5. Dispatches WhatsApp update whenever an order's status changes
 * (Confirmed, Packed, Dispatched/Out for Delivery, Delivered, Cancelled).
 */
export async function notifyOrderStatusChanged({
  order,
  customer,
  farmer,
  nextStatus,
  note = '',
}) {
  try {
    const slotStr = `${formatDateShort(order.deliverySlot?.date)} (${order.deliverySlot?.timeSlot})`;
    const meta = STATUS_TEMPLATE_MAP[nextStatus] || {
      type: 'order_status_changed',
      headline: '📦 *FarmDirect Order Update*',
    };

    const customerMessage = [
      meta.headline,
      `Order *${order.orderNumber}* is now: *${nextStatus}*`,
      `Delivery Window: ${slotStr}`,
      note ? `Note: ${note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const tasks = [];
    if (customer?._id) {
      tasks.push(
        sendWhatsAppNotification({
          recipientId: customer._id,
          orderId: order._id,
          phone: order.deliveryAddress?.phone || customer.phone,
          sandboxJoined: Boolean(customer.whatsappSandboxJoined),
          eventType: 'order_status_changed',
          notificationType: meta.type,
          eventKey: `order_status:${nextStatus}:${order._id}:${customer._id}`,
          templateName: meta.type,
          messageBody: customerMessage,
        })
      );
    }

    if (nextStatus === 'Cancelled' && farmer?._id) {
      const farmerCancelMsg = `⚠️ *Order Cancelled*: ${order.orderNumber} was marked Cancelled. Inventory stock has been restored.`;
      tasks.push(
        sendWhatsAppNotification({
          recipientId: farmer._id,
          orderId: order._id,
          phone: farmer.phone,
          sandboxJoined: Boolean(farmer.whatsappSandboxJoined),
          eventType: 'order_status_changed',
          notificationType: 'farmer_order_cancelled',
          eventKey: `order_status:Cancelled:${order._id}:${farmer._id}`,
          templateName: 'farmer_order_cancelled',
          messageBody: farmerCancelMsg,
        })
      );
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('notifyOrderStatusChanged error (non-blocking):', err.message);
  }
}

/**
 * Notify buyers who placed pre-harvest crop reservations when harvest status advances.
 */
export async function notifyHarvestStatusUpdated({
  product,
  farmName = 'FarmDirect Grower',
  orders = [],
  harvestStatus,
  note = '',
}) {
  try {
    const statusLabels = {
      scheduled: 'Scheduled',
      harvesting: 'Harvesting Underway',
      ready_to_ship: 'Harvested & Ready to Ship',
    };
    const humanLabel = statusLabels[harvestStatus] || harvestStatus;
    const tasks = [];

    for (const ord of orders) {
      const customer = ord.customerId;
      if (!customer?._id) continue;

      const msg = [
        `🌾 *Pre-Harvest Crop Update*`,
        `Produce: *${product.name}* from ${farmName}`,
        `Harvest Status: *${humanLabel}*`,
        product.expectedHarvestDate
          ? `Harvest Window: ${formatDateShort(product.expectedHarvestDate)}`
          : '',
        `Order Reference: ${ord.orderNumber}`,
        note ? `Farmer Note: ${note}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      tasks.push(
        sendWhatsAppNotification({
          recipientId: customer._id,
          orderId: ord._id,
          phone: ord.deliveryAddress?.phone || customer.phone,
          sandboxJoined: Boolean(customer.whatsappSandboxJoined),
          eventType: 'harvest_update',
          notificationType: `harvest_${harvestStatus}`,
          eventKey: `harvest_update:${harvestStatus}:${product._id}:${ord._id}`,
          templateName: 'buyer_harvest_update',
          messageBody: msg,
        })
      );
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('notifyHarvestStatusUpdated error (non-blocking):', err.message);
  }
}
