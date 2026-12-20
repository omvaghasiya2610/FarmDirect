import mongoose from 'mongoose';

export const BULK_REQUEST_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'countered',
  'converted_to_order',
  'cancelled',
];

export const RECURRING_FREQUENCIES = ['none', 'weekly', 'monthly'];

const bulkHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: BULK_REQUEST_STATUSES,
      required: true,
    },
    actorRole: {
      type: String,
      enum: ['restaurant', 'farmer', 'admin'],
      required: true,
    },
    pricePerUnit: { type: Number },
    note: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bulkRequestSchema = new mongoose.Schema(
  {
    buyerId: {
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
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
    },
    unit: {
      type: String,
      enum: ['kg', 'quintal', 'dozen'],
      required: true,
    },
    proposedPricePerUnit: {
      type: Number,
      required: [true, 'Proposed price per unit is required'],
      min: [0.01, 'Proposed price must be greater than 0'],
    },
    counterPricePerUnit: {
      type: Number,
      min: [0.01, 'Counter price must be greater than 0'],
    },
    agreedPricePerUnit: {
      type: Number,
      min: [0.01, 'Agreed price must be greater than 0'],
    },
    requiredDeliveryDate: {
      type: Date,
      required: [true, 'Required delivery date is required'],
    },
    deliveryTimeSlot: {
      type: String,
      default: '07:00 AM - 10:00 AM',
    },
    recurring: {
      type: String,
      enum: RECURRING_FREQUENCIES,
      default: 'none',
    },
    deliveryAddress: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' },
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    farmerNotes: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: BULK_REQUEST_STATUSES,
      default: 'pending',
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
    },
    statusHistory: {
      type: [bulkHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const BulkRequest = mongoose.model('BulkRequest', bulkRequestSchema);
export default BulkRequest;
