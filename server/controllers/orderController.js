import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  FarmerProfile,
  Notification,
  Order,
  Product,
  Review,
} from '../models/index.js';
import {
  notifyOrderPlaced,
  notifyOrderStatusChanged,
} from '../services/notificationService.js';
import {
  emitOrderUpdate,
  subscribeOrderUpdates,
} from '../services/orderEventBus.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';
import { computeBatchCode } from '../utils/traceability.js';

export const DELIVERY_TIME_SLOTS = [
  '07:00 AM - 10:00 AM',
  '11:00 AM - 02:00 PM',
  '04:00 PM - 07:00 PM',
  '07:00 PM - 09:30 PM',
];

const VALID_TRANSITIONS = {
  Placed: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packed', 'Cancelled'],
  Packed: ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

const computeRescuedKg = (unit, qty) => {
  const numericQty = Number(qty) || 0;
  if (unit === 'quintal') return roundMoney(numericQty * 100);
  if (unit === 'dozen') return roundMoney(numericQty * 2);
  return roundMoney(numericQty);
};

const generateOrderNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FD-${datePart}-${randPart}`;
};

const getApplicableDiscountPercent = (bulkDiscounts, quantity) => {
  if (!Array.isArray(bulkDiscounts) || bulkDiscounts.length === 0) return 0;
  const eligible = bulkDiscounts
    .filter((tier) => quantity >= tier.minQty)
    .sort((a, b) => b.discountPercent - a.discountPercent);
  return eligible[0]?.discountPercent || 0;
};

/**
 * Helper to restore stock if order creation fails mid-batch or an order is cancelled.
 */
async function restoreProductStock(items) {
  for (const item of items) {
    const inc = {
      availableStock: item.quantity,
      totalSold: -item.quantity,
    };
    if (item.listingType === 'pre_harvest') {
      inc.reservedStock = -item.quantity;
    }
    await Product.findByIdAndUpdate(item.productId, { $inc: inc });
  }
}

/**
 * @desc    Return available delivery slots
 * @route   GET /api/orders/delivery-slots
 * @access  Public
 */
export const getDeliverySlots = (req, res) => {
  return sendSuccess(
    res,
    { slots: DELIVERY_TIME_SLOTS },
    'Delivery slots fetched successfully'
  );
};

/**
 * @desc    Create one or more orders (grouped per farmer) with stock verification & atomic decrement
 * @route   POST /api/orders
 * @access  Private (Customer, Restaurant)
 */
export const createOrders = asyncHandler(async (req, res, next) => {
  const {
    items,
    deliveryAddress,
    deliverySlot,
    paymentMethod = 'cod',
    reservationPaymentMode = 'full',
    notes = '',
  } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return next(new AppError('Your cart is empty. Add at least one product.', 400));
  }

  // Validate delivery date (cannot be strictly before today's local/UTC date)
  const slotDate = new Date(deliverySlot?.date);
  if (Number.isNaN(slotDate.getTime())) {
    return next(new AppError('Please choose a valid delivery date.', 400));
  }
  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);
  const slotMidnight = new Date(slotDate);
  slotMidnight.setHours(0, 0, 0, 0);
  if (slotMidnight < todayMidnight) {
    return next(new AppError('Delivery date cannot be in the past.', 400));
  }

  if (!DELIVERY_TIME_SLOTS.includes(deliverySlot?.timeSlot)) {
    return next(new AppError('Please select a valid delivery time slot.', 400));
  }

  // Merge duplicate productIds in payload and track per-item payment options
  const requestedMap = new Map();
  const paymentOptionMap = new Map();
  for (const entry of items) {
    if (!mongoose.Types.ObjectId.isValid(entry.productId)) {
      return next(new AppError('Invalid product ID in cart.', 400));
    }
    const qty = Number(entry.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return next(new AppError('Product quantity must be a positive integer.', 400));
    }
    requestedMap.set(
      entry.productId,
      (requestedMap.get(entry.productId) || 0) + qty
    );
    const chosenOption =
      entry.paymentOption === 'deposit' || reservationPaymentMode === 'deposit'
        ? 'deposit'
        : 'full';
    paymentOptionMap.set(entry.productId, chosenOption);
  }

  const productIds = [...requestedMap.keys()];
  const dbProducts = await Product.find({
    _id: { $in: productIds },
    isActive: true,
  });

  if (dbProducts.length !== productIds.length) {
    return next(
      new AppError(
        'One or more products in your cart are no longer available.',
        400
      )
    );
  }

  // Validate minOrderQty, harvest windows, flash rescue expiry & initial stock before atomic updates
  const now = new Date();
  const productById = new Map(dbProducts.map((p) => [p._id.toString(), p]));
  for (const [prodId, qty] of requestedMap.entries()) {
    const prod = productById.get(prodId);
    if (
      prod.listingType === 'flash_rescue' &&
      (prod.isRescueExpired ||
        !prod.rescueExpiresAt ||
        new Date(prod.rescueExpiresAt) <= now)
    ) {
      if (!prod.isRescueExpired) {
        await Product.findByIdAndUpdate(prod._id, {
          $set: { isRescueExpired: true },
        });
      }
      return next(
        new AppError(
          `Flash rescue deal for ${prod.name} has expired and cannot be purchased.`,
          400
        )
      );
    }
    if (qty < prod.minOrderQty) {
      return next(
        new AppError(
          `Minimum order quantity for ${prod.name} is ${prod.minOrderQty} ${prod.unit}.`,
          400
        )
      );
    }
    if (prod.availableStock < qty) {
      return next(
        new AppError(
          `Only ${prod.availableStock} ${prod.unit} of ${prod.name} remaining in stock.`,
          409
        )
      );
    }
    if (
      prod.listingType === 'pre_harvest' &&
      prod.expectedHarvestDate &&
      prod.harvestStatus !== 'ready_to_ship'
    ) {
      const expectedMid = new Date(prod.expectedHarvestDate);
      expectedMid.setHours(0, 0, 0, 0);
      if (slotMidnight < expectedMid) {
        return next(
          new AppError(
            `Delivery date for pre-harvest ${prod.name} must be on or after ${expectedMid.toISOString().split('T')[0]}.`,
            400
          )
        );
      }
    }
  }

  // Atomically decrement availableStock (and increment reservedStock for pre-harvest)
  const decrementedItems = [];
  try {
    for (const [prodId, qty] of requestedMap.entries()) {
      const prod = productById.get(prodId);
      const incFields = {
        availableStock: -qty,
        totalSold: qty,
        ...(prod.listingType === 'pre_harvest' ? { reservedStock: qty } : {}),
      };
      const updated = await Product.findOneAndUpdate(
        { _id: prodId, isActive: true, availableStock: { $gte: qty } },
        { $inc: incFields },
        { new: true }
      );
      if (!updated) {
        throw new AppError(
          `Insufficient stock for ${prod?.name || 'requested product'}.`,
          409
        );
      }
      decrementedItems.push({
        productId: prodId,
        quantity: qty,
        listingType: prod.listingType,
      });
    }
  } catch (err) {
    await restoreProductStock(decrementedItems);
    return next(err);
  }

  // Group items by farmerId so each farmer receives and manages their own Order
  const itemsByFarmer = new Map();
  for (const [prodId, qty] of requestedMap.entries()) {
    const prod = productById.get(prodId);
    const farmerKey = prod.farmerId.toString();
    if (!itemsByFarmer.has(farmerKey)) {
      itemsByFarmer.set(farmerKey, []);
    }
    const discountPercent = getApplicableDiscountPercent(prod.bulkDiscounts, qty);
    const lineGross = roundMoney(prod.pricePerUnit * qty);
    const lineDiscount = roundMoney(lineGross * (discountPercent / 100));
    const lineSubtotal = roundMoney(lineGross - lineDiscount);

    const isPreHarvest = prod.listingType === 'pre_harvest';
    const paymentOption =
      isPreHarvest && paymentOptionMap.get(prodId) === 'deposit'
        ? 'deposit'
        : 'full';
    const depositPercent =
      paymentOption === 'deposit'
        ? Number(prod.reservationDepositPercent || 25)
        : 100;
    const depositPaidAmount =
      paymentOption === 'deposit'
        ? roundMoney(lineSubtotal * (depositPercent / 100))
        : lineSubtotal;
    const balanceDueAmount = roundMoney(lineSubtotal - depositPaidAmount);
    const itemRescuedKg =
      prod.listingType === 'flash_rescue'
        ? computeRescuedKg(prod.unit, qty)
        : 0;

    itemsByFarmer.get(farmerKey).push({
      productId: prod._id,
      name: prod.name,
      category: prod.category,
      pricePerUnit: prod.pricePerUnit,
      unit: prod.unit,
      quantity: qty,
      discountPercent,
      lineGross,
      lineDiscount,
      subtotal: lineSubtotal,
      image: prod.images?.[0] || '',
      harvestDate: prod.harvestDate,
      isOrganic: Boolean(prod.isOrganic),
      batchCode: computeBatchCode({
        productId: prod._id,
        farmerId: prod.farmerId,
        harvestDate: prod.harvestDate,
      }),
      listingType: prod.listingType || 'ready',
      expectedHarvestDate: prod.expectedHarvestDate || null,
      paymentOption,
      depositPercent,
      depositPaidAmount,
      balanceDueAmount,
      originalPrice: prod.originalPrice || null,
      rescueDiscountPercent: prod.rescueDiscountPercent || 0,
      rescuedKg: itemRescuedKg,
    });
  }

  const commissionPercent = Number(process.env.PLATFORM_COMMISSION_PERCENT || 5);
  const createdOrders = [];

  try {
    for (const [farmerId, farmerItems] of itemsByFarmer.entries()) {
      const itemsTotal = roundMoney(
        farmerItems.reduce((sum, i) => sum + i.lineGross, 0)
      );
      const discountTotal = roundMoney(
        farmerItems.reduce((sum, i) => sum + i.lineDiscount, 0)
      );
      const netItemsTotal = roundMoney(itemsTotal - discountTotal);
      const deliveryFee = netItemsTotal >= 500 ? 0 : 40;
      const totalContractValue = roundMoney(netItemsTotal + deliveryFee);

      const hasPreHarvest = farmerItems.some(
        (i) => i.listingType === 'pre_harvest'
      );
      const hasFlashRescue = farmerItems.some(
        (i) => i.listingType === 'flash_rescue'
      );
      const rescuedKg = roundMoney(
        farmerItems.reduce((sum, i) => sum + (i.rescuedKg || 0), 0)
      );
      const hasDepositLine = farmerItems.some(
        (i) => i.paymentOption === 'deposit'
      );
      const dueNowItemsTotal = roundMoney(
        farmerItems.reduce((sum, i) => sum + i.depositPaidAmount, 0)
      );
      const grandTotal = hasDepositLine
        ? dueNowItemsTotal
        : totalContractValue;
      const remainingBalanceOnHarvest = roundMoney(
        Math.max(0, totalContractValue - grandTotal)
      );

      const commissionBase = hasDepositLine ? dueNowItemsTotal : netItemsTotal;
      const platformCommissionAmount = roundMoney(
        commissionBase * (commissionPercent / 100)
      );
      const farmerPayoutAmount = roundMoney(
        commissionBase - platformCommissionAmount
      );

      const cleanItems = farmerItems.map(
        ({ lineGross, lineDiscount, ...orderItem }) => orderItem
      );

      const order = await Order.create({
        orderNumber: generateOrderNumber(),
        customerId: req.user._id,
        farmerId,
        customerRole: req.user.role === 'restaurant' ? 'restaurant' : 'customer',
        items: cleanItems,
        deliveryAddress,
        deliverySlot: {
          date: slotDate,
          timeSlot: deliverySlot.timeSlot,
        },
        totals: {
          itemsTotal,
          discountTotal,
          deliveryFee,
          platformCommissionPercent: commissionPercent,
          platformCommissionAmount,
          farmerPayoutAmount,
          grandTotal,
        },
        orderType: hasPreHarvest
          ? 'pre_harvest'
          : hasFlashRescue
          ? 'flash_rescue'
          : 'standard',
        isPreHarvestReservation: hasPreHarvest,
        rescuedKg,
        paymentPlan: {
          mode: hasDepositLine ? 'deposit' : 'full',
          depositPercent:
            hasDepositLine && totalContractValue > 0
              ? Math.round((grandTotal / totalContractValue) * 100)
              : 100,
          amountDueNow: grandTotal,
          remainingBalanceOnHarvest,
          totalContractValue,
        },
        payment: {
          method: paymentMethod === 'razorpay' ? 'razorpay' : 'cod',
          status: 'pending',
          gatewayMode: paymentMethod === 'razorpay' ? 'razorpay_test' : 'cod',
          verificationStatus: 'unverified',
          amount: grandTotal,
          amountPaise: Math.round(grandTotal * 100),
        },
        status: 'Placed',
        statusHistory: [
          {
            status: 'Placed',
            updatedBy: req.user._id,
            note:
              paymentMethod === 'razorpay'
                ? 'Order placed; awaiting online payment confirmation'
                : 'Order placed with Cash on Delivery',
          },
        ],
        isBulkOrder: req.user.role === 'restaurant',
        notes,
      });

      const populatedOrder = await Order.findById(order._id)
        .populate('farmerId', 'name phone whatsappSandboxJoined')
        .populate('customerId', 'name phone email whatsappSandboxJoined')
        .lean();
      createdOrders.push(populatedOrder);
    }
  } catch (err) {
    // Roll back stock and any partially created orders
    await restoreProductStock(decrementedItems);
    if (createdOrders.length > 0) {
      await Order.deleteMany({ _id: { $in: createdOrders.map((o) => o._id) } });
    }
    return next(err);
  }

  // Dispatch WhatsApp alerts safely (non-blocking if notification service fails)
  try {
    const farmerIds = createdOrders.map((o) => o.farmerId?._id).filter(Boolean);
    const farmProfiles = await FarmerProfile.find({ userId: { $in: farmerIds } })
      .select('userId farmName')
      .lean();
    const farmNameMap = new Map(
      farmProfiles.map((fp) => [fp.userId.toString(), fp.farmName])
    );

    await Promise.allSettled(
      createdOrders.map((ord) =>
        notifyOrderPlaced({
          order: ord,
          customer: ord.customerId,
          farmer: ord.farmerId,
          farmName:
            farmNameMap.get(ord.farmerId?._id?.toString()) ||
            ord.farmerId?.name ||
            'FarmDirect Grower',
        })
      )
    );
  } catch (notifyErr) {
    console.error('Order placed WhatsApp dispatch failed:', notifyErr.message);
  }

  const totalPayable = roundMoney(
    createdOrders.reduce((sum, o) => sum + o.totals.grandTotal, 0)
  );

  return sendSuccess(
    res,
    {
      orders: createdOrders,
      summary: {
        orderCount: createdOrders.length,
        totalPayable,
      },
    },
    createdOrders.length > 1
      ? `${createdOrders.length} farm orders placed successfully`
      : 'Order placed successfully',
    201
  );
});

/**
 * @desc    Get current customer/restaurant's order history
 * @route   GET /api/orders/my
 * @access  Private (Customer, Restaurant)
 */
export const getMyOrders = asyncHandler(async (req, res) => {
  const { status, orderType } = req.query;
  const query = { customerId: req.user._id };
  if (status) query.status = status;
  if (orderType && ['standard', 'pre_harvest', 'flash_rescue'].includes(orderType)) {
    query.orderType = orderType;
  }

  const orders = await Order.find(query)
    .populate('farmerId', 'name phone')
    .sort({ createdAt: -1 })
    .lean();

  // Attach farm names
  const farmerIds = [...new Set(orders.map((o) => o.farmerId?._id?.toString()).filter(Boolean))];
  const profiles = await FarmerProfile.find({ userId: { $in: farmerIds } })
    .select('userId farmName location')
    .lean();
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

  const enriched = orders.map((order) => ({
    ...order,
    farmerProfile: profileMap.get(order.farmerId?._id?.toString()) || null,
  }));

  return sendSuccess(res, { orders: enriched }, 'Orders fetched successfully');
});

/**
 * @desc    Get orders assigned to the authenticated farmer with schedule/status filters
 * @route   GET /api/orders/farmer
 * @access  Private (Farmer)
 */
export const getFarmerOrders = asyncHandler(async (req, res) => {
  const { status, date, orderType } = req.query;
  const query = { farmerId: req.user._id };

  if (status) {
    query.status = status;
  }
  if (orderType && ['standard', 'pre_harvest', 'flash_rescue'].includes(orderType)) {
    query.orderType = orderType;
  }

  if (date) {
    const start = new Date(date);
    if (!Number.isNaN(start.getTime())) {
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setHours(23, 59, 59, 999);
      query['deliverySlot.date'] = { $gte: start, $lte: end };
    }
  }

  const orders = await Order.find(query)
    .populate('customerId', 'name phone email businessName')
    .sort({ 'deliverySlot.date': 1, createdAt: -1 })
    .lean();

  // Group scheduled delivery summary across all active orders
  const activeOrders = await Order.find({
    farmerId: req.user._id,
    status: { $nin: ['Delivered', 'Cancelled'] },
  })
    .select('deliverySlot status')
    .lean();

  const scheduleSummary = {};
  for (const ord of activeOrders) {
    const dateKey = new Date(ord.deliverySlot.date).toISOString().split('T')[0];
    scheduleSummary[dateKey] = (scheduleSummary[dateKey] || 0) + 1;
  }

  return sendSuccess(
    res,
    { orders, scheduleSummary },
    'Farmer orders fetched successfully'
  );
});

/**
 * @desc    Get single order by ID (authorized buyer, farmer, or admin)
 * @route   GET /api/orders/:id
 * @access  Private
 */
export const getOrderById = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid order ID', 400));
  }

  const order = await Order.findById(id)
    .populate('customerId', 'name phone email businessName')
    .populate('farmerId', 'name phone email')
    .lean();

  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  const userId = req.user._id.toString();
  const isBuyer = order.customerId?._id?.toString() === userId;
  const isFarmer = order.farmerId?._id?.toString() === userId;
  const isAdmin = req.user.role === 'admin';

  if (!isBuyer && !isFarmer && !isAdmin) {
    return next(new AppError('You are not authorized to view this order.', 403));
  }

  const notifQuery = isAdmin
    ? { orderId: order._id }
    : { orderId: order._id, recipientId: req.user._id };

  const [farmerProfile, existingReviews, notifications, currentProducts] = await Promise.all([
    FarmerProfile.findOne({ userId: order.farmerId?._id })
      .select('farmName location isApproved rating')
      .lean(),
    Review.find({ orderId: order._id }).select('productId rating comment').lean(),
    Notification.find(notifQuery).sort({ createdAt: -1 }).lean(),
    Product.find({
      _id: { $in: (order.items || []).map((i) => i.productId) },
    })
      .select('_id harvestDate isOrganic farmerId')
      .lean(),
  ]);

  const prodMap = new Map(currentProducts.map((p) => [p._id.toString(), p]));
  const enrichedItems = (order.items || []).map((item) => {
    const live = prodMap.get(item.productId?.toString());
    const harvestDate = item.harvestDate || live?.harvestDate || order.createdAt;
    const isOrganic =
      typeof item.isOrganic === 'boolean' ? item.isOrganic : Boolean(live?.isOrganic);
    const batchCode =
      item.batchCode ||
      computeBatchCode({
        productId: item.productId,
        farmerId: order.farmerId?._id || order.farmerId,
        harvestDate,
      });
    return {
      ...item,
      harvestDate,
      isOrganic,
      batchCode,
    };
  });

  return sendSuccess(
    res,
    {
      order: { ...order, items: enrichedItems, farmerProfile },
      reviews: existingReviews,
      notifications,
    },
    'Order details fetched successfully'
  );
});

/**
 * @desc    Update order status (Farmer transitions, Buyer cancellation on early stages)
 * @route   PATCH /api/orders/:id/status
 * @access  Private
 */
export const updateOrderStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { status: nextStatus, note = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid order ID', 400));
  }

  const order = await Order.findById(id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  const userId = req.user._id.toString();
  const isBuyer = order.customerId.toString() === userId;
  const isFarmer = order.farmerId.toString() === userId;
  const isAdmin = req.user.role === 'admin';

  if (!isBuyer && !isFarmer && !isAdmin) {
    return next(new AppError('Not authorized to update this order.', 403));
  }

  // Buyers can only cancel Placed or Confirmed orders
  if (isBuyer && !isAdmin) {
    if (nextStatus !== 'Cancelled') {
      return next(
        new AppError('Buyers can only request order cancellation.', 403)
      );
    }
    if (!['Placed', 'Confirmed'].includes(order.status)) {
      return next(
        new AppError(
          `Cannot cancel an order once it is ${order.status}.`,
          400
        )
      );
    }
  }

  // Validate transition path (admins can override if needed, farmers follow flow)
  if (!isAdmin) {
    const allowedNext = VALID_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      return next(
        new AppError(
          `Cannot transition order from "${order.status}" to "${nextStatus}".`,
          400
        )
      );
    }
  }

  // Handle cancellation stock restoration & refund status
  if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
    await restoreProductStock(order.items);
    if (order.payment.status === 'paid') {
      order.payment.status = 'refunded';
    }
  }

  // Handle Delivered state: settle COD payment & credit farmer recorded payable balance
  if (nextStatus === 'Delivered' && order.status !== 'Delivered') {
    if (order.payment.method === 'cod' && order.payment.status === 'pending') {
      order.payment.status = 'paid';
      order.payment.gatewayMode = 'cod';
      order.payment.verificationStatus = 'verified';
      order.payment.amount = order.totals.grandTotal;
      order.payment.amountPaise = Math.round(order.totals.grandTotal * 100);
      order.payment.paidAt = new Date();
    }
    await FarmerProfile.findOneAndUpdate(
      { userId: order.farmerId },
      { $inc: { totalEarnings: order.totals.farmerPayoutAmount } }
    );
  }

  order.status = nextStatus;
  order.statusHistory.push({
    status: nextStatus,
    updatedBy: req.user._id,
    note: note || `Status updated to ${nextStatus}`,
  });

  await order.save();

  const updated = await Order.findById(order._id)
    .populate('customerId', 'name phone email whatsappSandboxJoined')
    .populate('farmerId', 'name phone whatsappSandboxJoined')
    .lean();

  emitOrderUpdate(updated);

  // Send automatic WhatsApp notification for status transition (non-blocking)
  try {
    await notifyOrderStatusChanged({
      order: updated,
      customer: updated.customerId,
      farmer: updated.farmerId,
      nextStatus,
      note,
    });
  } catch (notifyErr) {
    console.error('Status change WhatsApp dispatch failed:', notifyErr.message);
  }

  return sendSuccess(
    res,
    { order: updated },
    `Order status updated to ${nextStatus}`
  );
});

/**
 * @desc    Stream live SSE status and payment updates for an order
 * @route   GET /api/orders/:id/stream
 * @access  Private (Authorized Buyer, Farmer, or Admin)
 */
export const streamOrderUpdates = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid order ID', 400));
  }

  const order = await Order.findById(id)
    .select('orderNumber customerId farmerId status statusHistory payment totals updatedAt')
    .lean();

  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  const userId = req.user._id.toString();
  const isBuyer = order.customerId?.toString() === userId;
  const isFarmer = order.farmerId?.toString() === userId;
  const isAdmin = req.user.role === 'admin';

  if (!isBuyer && !isFarmer && !isAdmin) {
    return next(new AppError('You are not authorized to stream this order.', 403));
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  const sendEvent = (eventName, payload) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // Ignore write failures when client disconnects abruptly
    }
  };

  sendEvent('snapshot', {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    statusHistory: order.statusHistory || [],
    payment: order.payment || {},
    totals: order.totals || {},
    updatedAt: order.updatedAt,
  });

  const unsubscribe = subscribeOrderUpdates(id, (payload) => {
    sendEvent('order_update', payload);
  });

  const heartbeat = setInterval(() => {
    if (closed || res.writableEnded) return;
    try {
      res.write(': ping\n\n');
    } catch {
      // Ignore closed socket errors
    }
  }, 25000);
  heartbeat.unref?.();

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    if (!res.writableEnded) {
      res.end();
    }
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
});

/**
 * @desc    Submit a review for a product in a delivered order
 * @route   POST /api/orders/:id/reviews
 * @access  Private (Buyer of the order)
 */
export const createOrderReview = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { productId, rating, comment = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(productId)) {
    return next(new AppError('Invalid order or product ID', 400));
  }

  const order = await Order.findById(id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  if (order.customerId.toString() !== req.user._id.toString()) {
    return next(new AppError('Only the buyer can review this order.', 403));
  }

  if (order.status !== 'Delivered') {
    return next(
      new AppError('You can rate products after the order is delivered.', 400)
    );
  }

  const orderedItem = order.items.find(
    (item) => item.productId.toString() === productId
  );
  if (!orderedItem) {
    return next(new AppError('Product was not part of this order.', 400));
  }

  const review = await Review.create({
    orderId: order._id,
    productId,
    customerId: req.user._id,
    farmerId: order.farmerId,
    rating: Number(rating),
    comment,
  });

  // Recalculate Product and FarmerProfile aggregate ratings
  const [prodStats, farmerStats] = await Promise.all([
    Review.aggregate([
      { $match: { productId: new mongoose.Types.ObjectId(productId) } },
      {
        $group: {
          _id: null,
          avg: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]),
    Review.aggregate([
      { $match: { farmerId: order.farmerId } },
      {
        $group: {
          _id: null,
          avg: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  if (prodStats[0]) {
    await Product.findByIdAndUpdate(productId, {
      rating: roundMoney(prodStats[0].avg),
      totalReviews: prodStats[0].count,
    });
  }

  if (farmerStats[0]) {
    await FarmerProfile.findOneAndUpdate(
      { userId: order.farmerId },
      {
        rating: roundMoney(farmerStats[0].avg),
        totalReviews: farmerStats[0].count,
      }
    );
  }

  return sendSuccess(res, { review }, 'Thank you for your review!', 201);
});

/**
 * @desc    Re-validate stock/prices of a past order and return cart-ready items
 * @route   POST /api/orders/:id/reorder
 * @access  Private (Customer, Restaurant)
 */
export const reorderOrder = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid order ID', 400));
  }

  const order = await Order.findById(id).lean();
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  if (order.customerId.toString() !== req.user._id.toString()) {
    return next(
      new AppError('You are not authorized to reorder this order.', 403)
    );
  }

  const productIds = (order.items || []).map((item) => item.productId);
  const products = await Product.find({ _id: { $in: productIds } })
    .populate('farmerId', 'name isActive')
    .populate('farmerProfileId', 'farmName location isApproved')
    .lean();
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  const cartItems = [];
  const warnings = [];

  for (const item of order.items || []) {
    const prod = productMap.get(item.productId?.toString());
    if (
      !prod ||
      !prod.isActive ||
      prod.farmerId?.isActive === false ||
      !prod.farmerProfileId?.isApproved
    ) {
      warnings.push(
        `"${item.name}" is currently unavailable or unapproved and was skipped.`
      );
      continue;
    }

    if (
      prod.listingType === 'flash_rescue' &&
      (prod.isRescueExpired ||
        !prod.rescueExpiresAt ||
        new Date(prod.rescueExpiresAt) <= new Date())
    ) {
      warnings.push(
        `"${prod.name}" flash rescue deal has expired and was skipped.`
      );
      continue;
    }

    const minQty = Math.max(1, Number(prod.minOrderQty) || 1);
    if (prod.availableStock <= 0 || prod.availableStock < minQty) {
      warnings.push(
        `"${prod.name}" is out of stock (available: ${prod.availableStock} ${prod.unit}, minimum: ${minQty}) and was skipped.`
      );
      continue;
    }

    let quantity = Math.min(Number(item.quantity) || minQty, prod.availableStock);
    if (quantity < minQty) {
      quantity = Math.min(minQty, prod.availableStock);
    }

    if (quantity < item.quantity) {
      warnings.push(
        `"${prod.name}" quantity adjusted from ${item.quantity} to ${quantity} ${prod.unit} based on live stock.`
      );
    }

    if (Number(prod.pricePerUnit) !== Number(item.pricePerUnit)) {
      warnings.push(
        `"${prod.name}" price updated from ₹${item.pricePerUnit} to current ₹${prod.pricePerUnit}/${prod.unit}.`
      );
    }

    cartItems.push({
      productId: prod._id.toString(),
      farmerId: prod.farmerId?._id?.toString() || prod.farmerId?.toString(),
      farmerProfileId:
        prod.farmerProfileId?._id?.toString() ||
        prod.farmerProfileId?.toString() ||
        '',
      farmName: prod.farmerProfileId?.farmName || 'Local Farm',
      name: prod.name,
      category: prod.category,
      pricePerUnit: prod.pricePerUnit,
      unit: prod.unit,
      availableStock: prod.availableStock,
      minOrderQty: minQty,
      quantity,
      image: prod.images?.[0] || item.image || '',
      bulkDiscounts: prod.bulkDiscounts || [],
      harvestDate: prod.harvestDate,
      isOrganic: Boolean(prod.isOrganic),
      listingType: prod.listingType || 'ready',
      expectedHarvestDate: prod.expectedHarvestDate || null,
      reservationDepositPercent: prod.reservationDepositPercent || 25,
      harvestStatus: prod.harvestStatus || 'scheduled',
      originalPrice: prod.originalPrice || null,
      rescueDiscountPercent: prod.rescueDiscountPercent || 0,
      rescueExpiresAt: prod.rescueExpiresAt || null,
      rescueReason: prod.rescueReason || '',
      batchCode: computeBatchCode({
        productId: prod._id,
        farmerId: prod.farmerId?._id || prod.farmerId,
        harvestDate: prod.harvestDate,
      }),
    });
  }

  return sendSuccess(
    res,
    {
      sourceOrderNumber: order.orderNumber,
      cartItems,
      warnings,
      skippedCount: (order.items?.length || 0) - cartItems.length,
    },
    cartItems.length > 0
      ? `Validated ${cartItems.length} item(s) for reorder`
      : 'None of the items in this order are currently in stock'
  );
});
