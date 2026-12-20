import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'Placed',
  'Confirmed',
  'Packed',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

export const PAYMENT_METHODS = ['razorpay', 'cod'];
export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'failed',
  'cancelled',
  'refunded',
];

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    category: { type: String, required: true },
    pricePerUnit: { type: Number, required: true },
    unit: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    discountPercent: { type: Number, default: 0 },
    subtotal: { type: Number, required: true },
    image: { type: String, default: '' },
    harvestDate: { type: Date },
    isOrganic: { type: Boolean, default: false },
    batchCode: { type: String, trim: true, default: '' },
    listingType: {
      type: String,
      enum: ['ready', 'pre_harvest', 'flash_rescue'],
      default: 'ready',
    },
    expectedHarvestDate: { type: Date, default: null },
    paymentOption: {
      type: String,
      enum: ['full', 'deposit'],
      default: 'full',
    },
    depositPercent: { type: Number, default: 100 },
    depositPaidAmount: { type: Number, default: 0 },
    balanceDueAmount: { type: Number, default: 0 },
    originalPrice: { type: Number, default: null },
    rescueDiscountPercent: { type: Number, default: 0 },
    rescuedKg: { type: Number, default: 0 },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    note: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    customerRole: {
      type: String,
      enum: ['customer', 'restaurant'],
      default: 'customer',
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [
        (val) => val && val.length > 0,
        'Order must contain at least one item',
      ],
    },
    deliveryAddress: {
      street: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
      landmark: { type: String, trim: true, default: '' },
      phone: { type: String, required: true, trim: true },
    },
    deliverySlot: {
      date: { type: Date, required: true },
      timeSlot: { type: String, required: true },
    },
    totals: {
      itemsTotal: { type: Number, required: true },
      discountTotal: { type: Number, default: 0 },
      deliveryFee: { type: Number, default: 0 },
      platformCommissionPercent: { type: Number, required: true },
      platformCommissionAmount: { type: Number, required: true },
      farmerPayoutAmount: { type: Number, required: true },
      grandTotal: { type: Number, required: true },
    },
    payment: {
      method: {
        type: String,
        enum: PAYMENT_METHODS,
        required: true,
      },
      status: {
        type: String,
        enum: PAYMENT_STATUSES,
        default: 'pending',
      },
      gatewayMode: {
        type: String,
        enum: ['cod', 'demo_sandbox', 'razorpay_test', 'razorpay_live'],
        default: 'cod',
      },
      verificationStatus: {
        type: String,
        enum: ['unverified', 'verified', 'failed'],
        default: 'unverified',
      },
      amount: { type: Number, default: 0 },
      amountPaise: { type: Number, default: 0 },
      razorpayOrderId: { type: String, default: '' },
      razorpayPaymentId: { type: String, default: '' },
      razorpaySignature: { type: String, default: '' },
      failureReason: { type: String, default: '' },
      paidAt: { type: Date },
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Placed',
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    isBulkOrder: {
      type: Boolean,
      default: false,
    },
    orderType: {
      type: String,
      enum: ['standard', 'pre_harvest', 'flash_rescue'],
      default: 'standard',
      index: true,
    },
    isPreHarvestReservation: {
      type: Boolean,
      default: false,
    },
    rescuedKg: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentPlan: {
      mode: {
        type: String,
        enum: ['full', 'deposit'],
        default: 'full',
      },
      depositPercent: { type: Number, default: 100 },
      amountDueNow: { type: Number, default: 0 },
      remainingBalanceOnHarvest: { type: Number, default: 0 },
      totalContractValue: { type: Number, default: 0 },
    },
    bulkRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BulkRequest',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ farmerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ customerId: 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);
export default Order;
