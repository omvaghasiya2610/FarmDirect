import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Order } from '../models/index.js';
import {
  notifyPaymentFailed,
  notifyPaymentVerified,
} from '../services/notificationService.js';
import { emitOrderUpdate } from '../services/orderEventBus.js';
import {
  assertRazorpayTestModeOnly,
  computeRazorpaySignature,
  createGatewayOrder,
  getPublicPaymentConfig,
  refundGatewayPayment,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from '../services/paymentService.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';

/**
 * Shared helper to mark verified Razorpay Test Mode orders paid and dispatch non-blocking WhatsApp alerts.
 */
async function markOrdersPaidVerified({
  orders,
  gatewayMode = 'razorpay_test',
  paymentId,
  signature = '',
  updatedBy = null,
  note = '',
}) {
  const paidAt = new Date();
  const modifiedIds = [];

  for (const order of orders) {
    if (order.payment.status === 'paid' || order.status === 'Cancelled') {
      continue;
    }
    order.payment.method = 'razorpay';
    order.payment.status = 'paid';
    order.payment.gatewayMode = gatewayMode;
    order.payment.verificationStatus = 'verified';
    order.payment.amount = order.totals.grandTotal;
    order.payment.amountPaise = Math.round(order.totals.grandTotal * 100);
    order.payment.razorpayPaymentId = paymentId;
    if (signature) {
      order.payment.razorpaySignature = signature;
    }
    order.payment.failureReason = '';
    order.payment.paidAt = paidAt;
    order.statusHistory.push({
      status: order.status,
      ...(updatedBy ? { updatedBy } : {}),
      note: note || `Razorpay Test Mode payment verified (${paymentId})`,
    });
    await order.save();
    emitOrderUpdate(order);
    modifiedIds.push(order._id);
  }

  if (modifiedIds.length === 0) {
    return [];
  }

  const updatedOrders = await Order.find({ _id: { $in: modifiedIds } })
    .populate('farmerId', 'name phone whatsappSandboxJoined')
    .populate('customerId', 'name phone email whatsappSandboxJoined')
    .lean();

  await Promise.allSettled(
    updatedOrders.map((ord) =>
      notifyPaymentVerified({
        order: ord,
        customer: ord.customerId,
        farmer: ord.farmerId,
      })
    )
  );

  return updatedOrders;
}

/**
 * @desc    Return public Razorpay Test Mode key & mode for frontend checkout
 * @route   GET /api/payments/config
 * @access  Private
 */
export const getPaymentConfig = (req, res) => {
  return sendSuccess(
    res,
    getPublicPaymentConfig(),
    'Payment configuration fetched'
  );
};

/**
 * @desc    Create a Razorpay TEST Mode order for one or more pending FarmDirect orders
 * @route   POST /api/payments/create-order
 * @access  Private (Customer, Restaurant)
 */
export const createPaymentOrder = asyncHandler(async (req, res, next) => {
  assertRazorpayTestModeOnly();
  const {
    orderIds,
    amountPaise: clientAmountPaise,
    amount: clientAmountRupees,
    useDemoSandbox = false,
  } = req.body;

  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return next(new AppError('At least one orderId is required.', 400));
  }

  for (const id of orderIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return next(new AppError(`Invalid order ID: ${id}`, 400));
    }
  }

  const uniqueIds = [...new Set(orderIds.map(String))];
  const orders = await Order.find({
    _id: { $in: uniqueIds },
    customerId: req.user._id,
  });

  if (orders.length !== uniqueIds.length) {
    return next(
      new AppError('One or more orders were not found for your account.', 404)
    );
  }

  for (const order of orders) {
    if (order.status === 'Cancelled') {
      return next(
        new AppError(`Order ${order.orderNumber} is already cancelled.`, 400)
      );
    }
    if (order.payment.status === 'paid') {
      return next(
        new AppError(`Order ${order.orderNumber} has already been paid.`, 409)
      );
    }
    if (!Number.isFinite(order.totals?.grandTotal) || order.totals.grandTotal < 1) {
      return next(
        new AppError(
          `Invalid order amount for ${order.orderNumber}. Amount must be at least ₹1.00.`,
          400
        )
      );
    }
  }

  const totalRupees = orders.reduce((sum, o) => sum + o.totals.grandTotal, 0);
  const amountPaise = Math.round(totalRupees * 100);

  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    return next(
      new AppError('Invalid order amount. Minimum payable amount is ₹1.00 (100 paise).', 400)
    );
  }

  // Reject any unauthorized client attempt to alter backend-calculated amount
  if (
    clientAmountPaise !== undefined &&
    Number(clientAmountPaise) !== amountPaise
  ) {
    return next(
      new AppError(
        'Unauthorized amount modification detected. Order amount is fixed on the backend.',
        400
      )
    );
  }
  if (
    clientAmountRupees !== undefined &&
    Math.round(Number(clientAmountRupees) * 100) !== amountPaise
  ) {
    return next(
      new AppError(
        'Unauthorized amount modification detected. Order amount is fixed on the backend.',
        400
      )
    );
  }

  const receipt =
    orders.length === 1
      ? orders[0].orderNumber
      : `FD-BATCH-${Date.now().toString().slice(-8)}`;

  const gatewayOrder = await createGatewayOrder({
    amountPaise,
    receipt,
    useDemoSandbox: Boolean(useDemoSandbox),
    notes: {
      customerId: req.user._id.toString(),
      orderNumbers: orders.map((o) => o.orderNumber).join(','),
      mode: useDemoSandbox ? 'demo_sandbox' : 'razorpay_test',
    },
  });

  const targetMode = gatewayOrder.isDemoMode ? 'demo_sandbox' : 'razorpay_test';

  for (const order of orders) {
    order.payment.method = 'razorpay';
    order.payment.status = 'pending';
    order.payment.gatewayMode = targetMode;
    order.payment.verificationStatus = 'unverified';
    order.payment.amount = order.totals.grandTotal;
    order.payment.amountPaise = Math.round(order.totals.grandTotal * 100);
    order.payment.razorpayOrderId = gatewayOrder.id;
    order.payment.failureReason = '';
    await order.save();
  }

  const publicCfg = getPublicPaymentConfig();

  return sendSuccess(
    res,
    {
      razorpayOrderId: gatewayOrder.id,
      amountPaise: gatewayOrder.amount,
      amountRupees: totalRupees,
      currency: gatewayOrder.currency,
      keyId: gatewayOrder.isDemoMode ? 'rzp_test_demo_sandbox' : publicCfg.keyId,
      isDemoMode: gatewayOrder.isDemoMode,
      isTestMode: true,
      gatewayMode: targetMode,
      orderIds: uniqueIds,
    },
    gatewayOrder.isDemoMode
      ? 'Development demo simulator order created (explicitly selected)'
      : 'Razorpay test order created via Razorpay API'
  );
});

/**
 * @desc    Verify Razorpay TEST Mode HMAC-SHA256 signature and mark orders paid
 * @route   POST /api/payments/verify
 * @access  Private (Customer, Restaurant)
 */
export const verifyPayment = asyncHandler(async (req, res, next) => {
  assertRazorpayTestModeOnly();
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    orderIds,
  } = req.body;

  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return next(new AppError('orderIds are required for payment verification.', 400));
  }

  const uniqueIds = [...new Set(orderIds.map(String))];
  for (const id of uniqueIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return next(new AppError(`Invalid order ID: ${id}`, 400));
    }
  }

  const orders = await Order.find({
    _id: { $in: uniqueIds },
    customerId: req.user._id,
    'payment.razorpayOrderId': razorpay_order_id,
  });

  if (orders.length !== uniqueIds.length) {
    return next(
      new AppError('Matching orders for this Razorpay transaction were not found.', 404)
    );
  }

  // Prevent duplicate payment verification / replay attacks
  for (const order of orders) {
    if (order.status === 'Cancelled') {
      return next(
        new AppError(`Cannot verify payment for cancelled order ${order.orderNumber}.`, 400)
      );
    }
    if (order.payment.status === 'paid') {
      return next(
        new AppError(
          `Duplicate payment detected: Order ${order.orderNumber} is already verified and paid.`,
          409
        )
      );
    }
  }

  const existingPaymentIdOrder = await Order.findOne({
    'payment.razorpayPaymentId': razorpay_payment_id,
    'payment.status': 'paid',
  }).select('orderNumber');

  if (existingPaymentIdOrder) {
    return next(
      new AppError(
        `Duplicate Razorpay Payment ID (${razorpay_payment_id}) already processed for order ${existingPaymentIdOrder.orderNumber}.`,
        409
      )
    );
  }

  if (String(razorpay_order_id).startsWith('order_demo_')) {
    return next(
      new AppError(
        'Demo simulator orders cannot be verified via the official Razorpay signature verification endpoint.',
        400
      )
    );
  }

  const isValid = verifyRazorpaySignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
    isDemoOrder: false,
  });

  if (!isValid) {
    for (const order of orders) {
      if (order.payment.status !== 'paid') {
        order.payment.status = 'failed';
        order.payment.verificationStatus = 'failed';
        order.payment.failureReason = 'Razorpay payment signature verification failed';
        order.statusHistory.push({
          status: order.status,
          updatedBy: req.user._id,
          note: 'Razorpay payment signature verification failed',
        });
        await order.save();
      }
    }

    const failedOrders = await Order.find({ _id: { $in: uniqueIds } })
      .populate('customerId', 'name phone email whatsappSandboxJoined')
      .lean();
    await Promise.allSettled(
      failedOrders.map((ord) =>
        notifyPaymentFailed({
          order: ord,
          customer: ord.customerId,
          reason: 'Signature verification failed',
        })
      )
    );

    return next(
      new AppError('Payment signature verification failed. Please retry.', 400)
    );
  }

  const gatewayMode = 'razorpay_test';
  const updatedOrders = await markOrdersPaidVerified({
    orders,
    gatewayMode,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    updatedBy: req.user._id,
    note: `Razorpay Test Mode payment verified (${razorpay_payment_id})`,
  });

  return sendSuccess(
    res,
    { verified: true, testMode: true, gatewayMode, orders: updatedOrders },
    'Payment verified successfully (Test Mode)'
  );
});

/**
 * @desc    Explicit development-only demo payment simulator (only processes explicitly created order_demo_* orders)
 * @route   POST /api/payments/demo-checkout
 * @access  Private (Customer, Restaurant)
 */
export const completeDemoPayment = asyncHandler(async (req, res, next) => {
  assertRazorpayTestModeOnly();
  if (process.env.NODE_ENV === 'production') {
    return next(
      new AppError('Development demo payment simulator is disabled in production.', 403)
    );
  }

  const { razorpay_order_id, orderIds, channel = 'upi', outcome = 'success' } =
    req.body;

  if (!String(razorpay_order_id).startsWith('order_demo_')) {
    return next(
      new AppError(
        'Cannot execute demo simulator on a real Razorpay order. Use official Razorpay Checkout.',
        403
      )
    );
  }

  const uniqueIds = [...new Set((orderIds || []).map(String))];
  const orders = await Order.find({
    _id: { $in: uniqueIds },
    customerId: req.user._id,
    'payment.razorpayOrderId': razorpay_order_id,
    'payment.gatewayMode': 'demo_sandbox',
  });

  if (orders.length !== uniqueIds.length) {
    return next(
      new AppError('Matching explicitly selected demo_sandbox orders were not found.', 404)
    );
  }

  for (const order of orders) {
    if (order.status === 'Cancelled') {
      return next(
        new AppError(`Cannot pay for cancelled order ${order.orderNumber}.`, 400)
      );
    }
    if (order.payment.status === 'paid') {
      return next(
        new AppError(
          `Duplicate payment detected: Order ${order.orderNumber} is already paid.`,
          409
        )
      );
    }
  }

  if (outcome !== 'success') {
    const failStatus = outcome === 'cancelled' ? 'cancelled' : 'failed';
    const failReason =
      failStatus === 'cancelled'
        ? 'Development demo checkout cancelled by user'
        : `Development demo payment (${channel.toUpperCase()}) failed as simulated`;

    for (const order of orders) {
      order.payment.status = failStatus;
      order.payment.gatewayMode = 'demo_sandbox';
      order.payment.verificationStatus =
        failStatus === 'cancelled' ? 'unverified' : 'failed';
      order.payment.failureReason = failReason;
      order.statusHistory.push({
        status: order.status,
        updatedBy: req.user._id,
        note: failReason,
      });
      await order.save();
    }

    if (failStatus === 'failed') {
      const failedOrders = await Order.find({ _id: { $in: uniqueIds } })
        .populate('customerId', 'name phone email whatsappSandboxJoined')
        .lean();
      await Promise.allSettled(
        failedOrders.map((ord) =>
          notifyPaymentFailed({
            order: ord,
            customer: ord.customerId,
            reason: failReason,
          })
        )
      );
    }

    return next(new AppError(failReason, 402));
  }

  const paymentId = `pay_demo_${channel}_${crypto.randomBytes(5).toString('hex')}`;
  const signature = computeRazorpaySignature(razorpay_order_id, paymentId, 'farmdirect_dev_demo_hmac_secret');

  const isValid = verifyRazorpaySignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
    isDemoOrder: true,
  });

  if (!isValid) {
    return next(new AppError('Signature mismatch in test simulation.', 500));
  }

  const updatedOrders = await markOrdersPaidVerified({
    orders,
    gatewayMode: 'demo_sandbox',
    paymentId,
    signature,
    updatedBy: req.user._id,
    note: `Razorpay Test Mode (${channel.toUpperCase()}) verified: ${paymentId}`,
  });

  return sendSuccess(
    res,
    {
      verified: true,
      testMode: true,
      gatewayMode: 'demo_sandbox',
      razorpay_payment_id: paymentId,
      orders: updatedOrders,
    },
    'Test payment verified successfully'
  );
});

/**
 * @desc    Mark pending orders as failed or cancelled when user dismisses/fails payment modal
 * @route   POST /api/payments/mark-failed
 * @access  Private (Customer, Restaurant)
 */
export const markPaymentFailed = asyncHandler(async (req, res, next) => {
  const {
    orderIds,
    status = 'failed',
    reason = 'Payment cancelled or failed',
  } = req.body;

  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return next(new AppError('orderIds are required.', 400));
  }

  const uniqueIds = [...new Set(orderIds.map(String))];
  for (const id of uniqueIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return next(new AppError(`Invalid order ID: ${id}`, 400));
    }
  }

  const targetStatus = status === 'cancelled' ? 'cancelled' : 'failed';
  const verificationStatus =
    targetStatus === 'cancelled' ? 'unverified' : 'failed';

  const matchingUnpaid = await Order.find({
    _id: { $in: uniqueIds },
    customerId: req.user._id,
    'payment.status': { $in: ['pending', 'failed', 'cancelled'] },
  }).select('_id');

  if (matchingUnpaid.length === 0) {
    return sendSuccess(res, { updated: false, status: targetStatus }, 'No pending orders updated');
  }

  await Order.updateMany(
    { _id: { $in: matchingUnpaid.map((o) => o._id) } },
    {
      $set: {
        'payment.status': targetStatus,
        'payment.verificationStatus': verificationStatus,
        'payment.failureReason': reason,
      },
      $push: {
        statusHistory: {
          status: 'Placed',
          updatedBy: req.user._id,
          note: reason,
        },
      },
    }
  );

  const updatedFailedOrCancelled = await Order.find({
    _id: { $in: matchingUnpaid.map((o) => o._id) },
  })
    .populate('customerId', 'name phone email whatsappSandboxJoined')
    .lean();

  updatedFailedOrCancelled.forEach((ord) => emitOrderUpdate(ord));

  if (targetStatus === 'failed') {
    await Promise.allSettled(
      updatedFailedOrCancelled.map((ord) =>
        notifyPaymentFailed({
          order: ord,
          customer: ord.customerId,
          reason,
        })
      )
    );
  }

  return sendSuccess(
    res,
    { updated: true, status: targetStatus },
    targetStatus === 'cancelled'
      ? 'Payment marked as cancelled'
      : 'Payment marked as failed'
  );
});

/**
 * @desc    Issue refund for a paid order (Farmer or Admin)
 * @route   POST /api/payments/refund
 * @access  Private (Farmer, Admin)
 */
export const refundOrderPayment = asyncHandler(async (req, res, next) => {
  assertRazorpayTestModeOnly();
  const { orderId } = req.body;
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    return next(new AppError('Invalid orderId', 400));
  }

  const order = await Order.findById(orderId);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  if (
    req.user.role === 'farmer' &&
    order.farmerId.toString() !== req.user._id.toString()
  ) {
    return next(new AppError('Not authorized to refund this order.', 403));
  }

  if (order.payment.status !== 'paid') {
    return next(new AppError('Only paid orders can be refunded.', 400));
  }

  const refund = await refundGatewayPayment(
    order.payment.razorpayPaymentId,
    Math.round(order.totals.grandTotal * 100)
  );

  order.payment.status = 'refunded';
  order.statusHistory.push({
    status: order.status,
    updatedBy: req.user._id,
    note: `Test Mode Refund processed (${refund.id})`,
  });
  await order.save();
  emitOrderUpdate(order);

  return sendSuccess(res, { order, refund }, 'Order payment refunded');
});

/**
 * @desc    Razorpay Webhook endpoint using raw body + HMAC-SHA256 verification
 * @route   POST /api/payments/webhook
 * @access  Public (Verified by X-Razorpay-Signature against RAZORPAY_WEBHOOK_SECRET)
 */
export const handleRazorpayWebhook = asyncHandler(async (req, res, next) => {
  assertRazorpayTestModeOnly();

  const signature = req.get('x-razorpay-signature');
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(JSON.stringify(req.body || {}), 'utf8');

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return next(
      new AppError('Invalid or missing Razorpay webhook signature.', 400)
    );
  }

  let eventPayload;
  try {
    eventPayload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return next(new AppError('Malformed webhook JSON payload.', 400));
  }

  const eventName = eventPayload?.event || '';
  const paymentEntity = eventPayload?.payload?.payment?.entity;
  const orderEntity = eventPayload?.payload?.order?.entity;
  const refundEntity = eventPayload?.payload?.refund?.entity;

  const razorpayOrderId =
    paymentEntity?.order_id || orderEntity?.id || '';
  const razorpayPaymentId =
    paymentEntity?.id || refundEntity?.payment_id || '';

  if (
    (eventName === 'payment.captured' || eventName === 'order.paid') &&
    razorpayOrderId &&
    !razorpayOrderId.startsWith('order_demo_')
  ) {
    const orders = await Order.find({
      'payment.razorpayOrderId': razorpayOrderId,
    });
    await markOrdersPaidVerified({
      orders,
      gatewayMode: 'razorpay_test',
      paymentId: razorpayPaymentId || `wh_pay_${razorpayOrderId}`,
      note: `Razorpay Webhook (${eventName}) reconciled payment ${razorpayPaymentId}`,
    });
  } else if (eventName === 'payment.failed' && razorpayOrderId) {
    const failReason =
      paymentEntity?.error_description || 'Razorpay webhook reported payment failed';
    const unpaid = await Order.find({
      'payment.razorpayOrderId': razorpayOrderId,
      'payment.status': { $in: ['pending', 'cancelled', 'failed'] },
    });
    for (const ord of unpaid) {
      ord.payment.status = 'failed';
      ord.payment.verificationStatus = 'failed';
      ord.payment.failureReason = failReason;
      if (razorpayPaymentId) {
        ord.payment.razorpayPaymentId = razorpayPaymentId;
      }
      ord.statusHistory.push({
        status: ord.status,
        note: `Webhook (${eventName}): ${failReason}`,
      });
      await ord.save();
      emitOrderUpdate(ord);
    }
    if (unpaid.length > 0) {
      const populated = await Order.find({ _id: { $in: unpaid.map((o) => o._id) } })
        .populate('customerId', 'name phone email whatsappSandboxJoined')
        .lean();
      await Promise.allSettled(
        populated.map((ord) =>
          notifyPaymentFailed({
            order: ord,
            customer: ord.customerId,
            reason: failReason,
          })
        )
      );
    }
  } else if (
    (eventName === 'refund.processed' || eventName === 'refund.created') &&
    razorpayPaymentId
  ) {
    const paidOrders = await Order.find({
      'payment.razorpayPaymentId': razorpayPaymentId,
      'payment.status': 'paid',
    });
    for (const ord of paidOrders) {
      ord.payment.status = 'refunded';
      ord.statusHistory.push({
        status: ord.status,
        note: `Webhook (${eventName}): Refund reconciled (${refundEntity?.id || razorpayPaymentId})`,
      });
      await ord.save();
      emitOrderUpdate(ord);
    }
  }

  return sendSuccess(
    res,
    { received: true, event: eventName },
    'Webhook processed'
  );
});
