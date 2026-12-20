import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  BulkRequest,
  FarmerProfile,
  Order,
  Product,
  User,
} from '../models/index.js';
import {
  notifyOrderPlaced,
  sendWhatsAppNotification,
} from '../services/notificationService.js';
import { DELIVERY_TIME_SLOTS } from './orderController.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';
import { computeBatchCode } from '../utils/traceability.js';

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

const generateOrderNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FD-${datePart}-${randPart}`;
};

/**
 * @desc    Submit a new bulk quote request (Restaurant buyers)
 * @route   POST /api/bulk-requests
 * @access  Private (Restaurant)
 */
export const createBulkRequest = asyncHandler(async (req, res, next) => {
  const {
    productId,
    quantity,
    proposedPricePerUnit,
    requiredDeliveryDate,
    deliveryTimeSlot = DELIVERY_TIME_SLOTS[0],
    recurring = 'none',
    deliveryAddress,
    notes = '',
  } = req.body;

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return next(new AppError('Invalid product ID', 400));
  }

  const product = await Product.findOne({ _id: productId, isActive: true });
  if (!product) {
    return next(new AppError('Product not found or inactive', 404));
  }

  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty < 1) {
    return next(new AppError('Quantity must be at least 1', 400));
  }

  const reqDate = new Date(requiredDeliveryDate);
  if (Number.isNaN(reqDate.getTime())) {
    return next(new AppError('Please provide a valid required delivery date', 400));
  }

  // Default proposed price uses best matching bulk tier if omitted
  let finalProposedPrice = Number(proposedPricePerUnit);
  if (!Number.isFinite(finalProposedPrice) || finalProposedPrice <= 0) {
    const eligibleTier = [...(product.bulkDiscounts || [])]
      .filter((t) => qty >= t.minQty)
      .sort((a, b) => b.discountPercent - a.discountPercent)[0];
    const discountPct = eligibleTier ? eligibleTier.discountPercent : 0;
    finalProposedPrice = roundMoney(product.pricePerUnit * (1 - discountPct / 100));
  }

  const addr = deliveryAddress || req.user.address || {};

  const bulkRequest = await BulkRequest.create({
    buyerId: req.user._id,
    farmerId: product.farmerId,
    productId: product._id,
    quantity: qty,
    unit: product.unit,
    proposedPricePerUnit: finalProposedPrice,
    requiredDeliveryDate: reqDate,
    deliveryTimeSlot: DELIVERY_TIME_SLOTS.includes(deliveryTimeSlot)
      ? deliveryTimeSlot
      : DELIVERY_TIME_SLOTS[0],
    recurring,
    deliveryAddress: {
      street: addr.street || '',
      city: addr.city || '',
      state: addr.state || '',
      pincode: addr.pincode || '',
    },
    notes,
    status: 'pending',
    statusHistory: [
      {
        status: 'pending',
        actorRole: 'restaurant',
        pricePerUnit: finalProposedPrice,
        note: `Requested ${qty} ${product.unit} (${recurring === 'none' ? 'One-time' : recurring})`,
      },
    ],
  });

  // Notify farmer non-blockingly via WhatsApp
  try {
    const farmerUser = await User.findById(product.farmerId).select('name phone');
    if (farmerUser) {
      await sendWhatsAppNotification({
        recipientId: farmerUser._id,
        bulkRequestId: bulkRequest._id,
        phone: farmerUser.phone,
        eventType: 'bulk_request',
        templateName: 'farmer_bulk_request',
        messageBody: `📦 *New Bulk Quote Request*\nBuyer: ${
          req.user.businessName || req.user.name
        }\nProduct: ${product.name} (${qty} ${product.unit})\nProposed Price: ₹${finalProposedPrice}/${product.unit}\nCadence: ${recurring}\nRespond in your FarmDirect Bulk Quotes panel.`,
      });
    }
  } catch (err) {
    console.error('Bulk request WhatsApp alert failed:', err.message);
  }

  const populated = await BulkRequest.findById(bulkRequest._id)
    .populate('productId', 'name category pricePerUnit unit availableStock bulkDiscounts images')
    .populate('farmerId', 'name phone')
    .lean();

  return sendSuccess(
    res,
    { bulkRequest: populated },
    'Bulk order quote request submitted',
    201
  );
});

/**
 * @desc    List restaurant buyer's bulk requests
 * @route   GET /api/bulk-requests/my
 * @access  Private (Restaurant)
 */
export const getMyBulkRequests = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = { buyerId: req.user._id };
  if (status) query.status = status;

  const requests = await BulkRequest.find(query)
    .populate('productId', 'name category pricePerUnit unit availableStock bulkDiscounts images')
    .populate('farmerId', 'name phone')
    .populate('orderId', 'orderNumber status totals payment')
    .sort({ createdAt: -1 })
    .lean();

  const farmerIds = [...new Set(requests.map((r) => r.farmerId?._id?.toString()).filter(Boolean))];
  const profiles = await FarmerProfile.find({ userId: { $in: farmerIds } })
    .select('userId farmName location')
    .lean();
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

  const enriched = requests.map((r) => ({
    ...r,
    farmerProfile: profileMap.get(r.farmerId?._id?.toString()) || null,
  }));

  return sendSuccess(
    res,
    { bulkRequests: enriched },
    'Bulk requests fetched successfully'
  );
});

/**
 * @desc    List incoming bulk requests for the authenticated farmer
 * @route   GET /api/bulk-requests/farmer
 * @access  Private (Farmer)
 */
export const getFarmerBulkRequests = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = { farmerId: req.user._id };
  if (status) query.status = status;

  const requests = await BulkRequest.find(query)
    .populate('buyerId', 'name businessName phone email address')
    .populate('productId', 'name category pricePerUnit unit availableStock bulkDiscounts images')
    .populate('orderId', 'orderNumber status totals payment')
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(
    res,
    { bulkRequests: requests },
    'Farmer bulk requests fetched successfully'
  );
});

/**
 * @desc    Farmer responds to a bulk request (accept, reject, or counter-offer)
 * @route   PATCH /api/bulk-requests/:id/respond
 * @access  Private (Farmer)
 */
export const respondToBulkRequest = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action, counterPricePerUnit, farmerNotes = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid bulk request ID', 400));
  }

  const bulkReq = await BulkRequest.findById(id).populate('productId', 'name unit');
  if (!bulkReq) {
    return next(new AppError('Bulk request not found', 404));
  }

  if (bulkReq.farmerId.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to respond to this bulk request', 403));
  }

  if (!['pending', 'countered'].includes(bulkReq.status)) {
    return next(
      new AppError(
        `Cannot respond to a bulk request with status "${bulkReq.status}".`,
        400
      )
    );
  }

  let nextStatus;
  let agreedPrice;

  if (action === 'accept') {
    nextStatus = 'accepted';
    agreedPrice = bulkReq.counterPricePerUnit || bulkReq.proposedPricePerUnit;
    bulkReq.agreedPricePerUnit = agreedPrice;
  } else if (action === 'counter') {
    const counter = Number(counterPricePerUnit);
    if (!Number.isFinite(counter) || counter <= 0) {
      return next(new AppError('Counter price must be greater than 0.', 400));
    }
    nextStatus = 'countered';
    bulkReq.counterPricePerUnit = roundMoney(counter);
  } else if (action === 'reject') {
    nextStatus = 'rejected';
  } else {
    return next(new AppError('Action must be accept, counter, or reject.', 400));
  }

  bulkReq.status = nextStatus;
  bulkReq.farmerNotes = farmerNotes;
  bulkReq.statusHistory.push({
    status: nextStatus,
    actorRole: 'farmer',
    pricePerUnit:
      nextStatus === 'countered'
        ? bulkReq.counterPricePerUnit
        : agreedPrice || bulkReq.proposedPricePerUnit,
    note: farmerNotes || `Farmer ${nextStatus} request`,
  });

  await bulkReq.save();

  // Notify buyer via WhatsApp (non-blocking)
  try {
    const buyer = await User.findById(bulkReq.buyerId).select('name phone');
    if (buyer) {
      const priceText =
        nextStatus === 'countered'
          ? `Counter Offer: ₹${bulkReq.counterPricePerUnit}/${bulkReq.unit}`
          : nextStatus === 'accepted'
          ? `Agreed Price: ₹${bulkReq.agreedPricePerUnit}/${bulkReq.unit}`
          : '';
      await sendWhatsAppNotification({
        recipientId: buyer._id,
        bulkRequestId: bulkReq._id,
        phone: buyer.phone,
        eventType: 'bulk_request',
        templateName: 'buyer_bulk_response',
        messageBody: `🌾 *Bulk Quote Update*: Your request for ${
          bulkReq.quantity
        } ${bulkReq.unit} of ${
          bulkReq.productId?.name || 'produce'
        } was *${nextStatus.toUpperCase()}*. ${priceText}`,
      });
    }
  } catch (err) {
    console.error('Buyer bulk response WhatsApp failed:', err.message);
  }

  const updated = await BulkRequest.findById(bulkReq._id)
    .populate('buyerId', 'name businessName phone email')
    .populate('productId', 'name category pricePerUnit unit availableStock bulkDiscounts')
    .lean();

  return sendSuccess(
    res,
    { bulkRequest: updated },
    `Bulk request ${nextStatus}`
  );
});

/**
 * @desc    Restaurant buyer accepts farmer's counter-offer or cancels request
 * @route   PATCH /api/bulk-requests/:id/buyer-action
 * @access  Private (Restaurant)
 */
export const buyerBulkAction = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action, note = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid bulk request ID', 400));
  }

  const bulkReq = await BulkRequest.findById(id);
  if (!bulkReq) {
    return next(new AppError('Bulk request not found', 404));
  }

  if (bulkReq.buyerId.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to modify this bulk request', 403));
  }

  if (action === 'accept_counter') {
    if (bulkReq.status !== 'countered' || !bulkReq.counterPricePerUnit) {
      return next(new AppError('No active counter-offer to accept.', 400));
    }
    bulkReq.status = 'accepted';
    bulkReq.agreedPricePerUnit = bulkReq.counterPricePerUnit;
    bulkReq.statusHistory.push({
      status: 'accepted',
      actorRole: 'restaurant',
      pricePerUnit: bulkReq.agreedPricePerUnit,
      note: note || 'Restaurant accepted farmer counter-offer',
    });
  } else if (action === 'cancel') {
    if (['converted_to_order', 'rejected', 'cancelled'].includes(bulkReq.status)) {
      return next(
        new AppError(`Cannot cancel request in "${bulkReq.status}" status.`, 400)
      );
    }
    bulkReq.status = 'cancelled';
    bulkReq.statusHistory.push({
      status: 'cancelled',
      actorRole: 'restaurant',
      note: note || 'Cancelled by restaurant buyer',
    });
  } else {
    return next(new AppError('Invalid action. Use accept_counter or cancel.', 400));
  }

  await bulkReq.save();

  return sendSuccess(
    res,
    { bulkRequest: bulkReq },
    action === 'accept_counter'
      ? 'Counter-offer accepted! Ready to convert into an order.'
      : 'Bulk request cancelled'
  );
});

/**
 * @desc    Convert an accepted bulk quote into an official Order and decrement stock
 * @route   POST /api/bulk-requests/:id/convert
 * @access  Private (Restaurant)
 */
export const convertBulkRequestToOrder = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { paymentMethod = 'cod', deliveryAddress } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid bulk request ID', 400));
  }

  const bulkReq = await BulkRequest.findById(id);
  if (!bulkReq) {
    return next(new AppError('Bulk request not found', 404));
  }

  if (bulkReq.buyerId.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to convert this bulk request', 403));
  }

  if (bulkReq.status !== 'accepted') {
    return next(
      new AppError(
        'Only accepted bulk quotes can be converted into an order.',
        400
      )
    );
  }

  // Atomically decrement product stock
  const product = await Product.findOneAndUpdate(
    {
      _id: bulkReq.productId,
      isActive: true,
      availableStock: { $gte: bulkReq.quantity },
    },
    { $inc: { availableStock: -bulkReq.quantity, totalSold: bulkReq.quantity } },
    { new: true }
  );

  if (!product) {
    return next(
      new AppError(
        'Insufficient current stock to fulfill this bulk order quantity.',
        409
      )
    );
  }

  const unitPrice = bulkReq.agreedPricePerUnit || bulkReq.proposedPricePerUnit;
  const itemsTotal = roundMoney(unitPrice * bulkReq.quantity);
  const commissionPercent = Number(process.env.PLATFORM_COMMISSION_PERCENT || 5);
  const platformCommissionAmount = roundMoney(
    itemsTotal * (commissionPercent / 100)
  );
  const farmerPayoutAmount = roundMoney(itemsTotal - platformCommissionAmount);

  const addr = deliveryAddress || bulkReq.deliveryAddress || req.user.address || {};
  const finalAddress = {
    street: addr.street || req.user.address?.street || 'Commercial Kitchen',
    city: addr.city || req.user.address?.city || 'City',
    state: addr.state || req.user.address?.state || 'State',
    pincode: addr.pincode || req.user.address?.pincode || '400001',
    phone: addr.phone || req.user.phone,
  };

  let order;
  try {
    order = await Order.create({
      orderNumber: generateOrderNumber(),
      customerId: req.user._id,
      farmerId: bulkReq.farmerId,
      customerRole: 'restaurant',
      items: [
        {
          productId: product._id,
          name: product.name,
          category: product.category,
          pricePerUnit: unitPrice,
          unit: product.unit,
          quantity: bulkReq.quantity,
          discountPercent: 0,
          subtotal: itemsTotal,
          image: product.images?.[0] || '',
          harvestDate: product.harvestDate,
          isOrganic: Boolean(product.isOrganic),
          batchCode: computeBatchCode({
            productId: product._id,
            farmerId: product.farmerId,
            harvestDate: product.harvestDate,
          }),
        },
      ],
      deliveryAddress: finalAddress,
      deliverySlot: {
        date: bulkReq.requiredDeliveryDate,
        timeSlot: bulkReq.deliveryTimeSlot || DELIVERY_TIME_SLOTS[0],
      },
      totals: {
        itemsTotal,
        discountTotal: 0,
        deliveryFee: 0, // Bulk orders qualify for free farm transport
        platformCommissionPercent: commissionPercent,
        platformCommissionAmount,
        farmerPayoutAmount,
        grandTotal: itemsTotal,
      },
      payment: {
        method: paymentMethod === 'razorpay' ? 'razorpay' : 'cod',
        status: 'pending',
        gatewayMode: paymentMethod === 'razorpay' ? 'razorpay_test' : 'cod',
        verificationStatus: 'unverified',
        amount: itemsTotal,
        amountPaise: Math.round(itemsTotal * 100),
      },
      status: 'Placed',
      statusHistory: [
        {
          status: 'Placed',
          updatedBy: req.user._id,
          note: `Bulk order created from quote (${bulkReq.recurring === 'none' ? 'One-time' : `${bulkReq.recurring} recurring`})`,
        },
      ],
      isBulkOrder: true,
      bulkRequestId: bulkReq._id,
      notes: bulkReq.notes,
    });
  } catch (err) {
    // Rollback stock if order creation fails
    await Product.findByIdAndUpdate(product._id, {
      $inc: { availableStock: bulkReq.quantity, totalSold: -bulkReq.quantity },
    });
    return next(err);
  }

  bulkReq.status = 'converted_to_order';
  bulkReq.orderId = order._id;
  bulkReq.statusHistory.push({
    status: 'converted_to_order',
    actorRole: 'restaurant',
    pricePerUnit: unitPrice,
    note: `Converted to Order ${order.orderNumber}`,
  });
  await bulkReq.save();

  // Send WhatsApp order confirmation & alert
  try {
    const [farmerUser, farmProfile] = await Promise.all([
      User.findById(bulkReq.farmerId).select('name phone'),
      FarmerProfile.findOne({ userId: bulkReq.farmerId }).select('farmName'),
    ]);
    await notifyOrderPlaced({
      order,
      customer: req.user,
      farmer: farmerUser,
      farmName: farmProfile?.farmName || farmerUser?.name || 'FarmDirect Grower',
    });
  } catch (err) {
    console.error('Bulk order WhatsApp alert failed:', err.message);
  }

  return sendSuccess(
    res,
    { order, bulkRequest: bulkReq },
    `Bulk order ${order.orderNumber} placed successfully`,
    201
  );
});
