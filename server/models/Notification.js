import mongoose from 'mongoose';

export const NOTIFICATION_CHANNELS = ['whatsapp', 'in-app'];
export const NOTIFICATION_STATUSES = ['pending', 'sent', 'failed', 'disabled'];
export const NOTIFICATION_EVENTS = [
  'order_placed',
  'payment_verified',
  'payment_failed',
  'order_status_changed',
  'harvest_update',
  'bulk_request',
  'farmer_approved',
  'system',
];

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
    },
    bulkRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BulkRequest',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    channel: {
      type: String,
      enum: NOTIFICATION_CHANNELS,
      default: 'whatsapp',
    },
    eventType: {
      type: String,
      enum: NOTIFICATION_EVENTS,
      required: true,
    },
    notificationType: {
      type: String,
      default: '',
      index: true,
    },
    eventKey: {
      type: String,
      default: undefined,
      index: true,
    },
    templateName: {
      type: String,
      default: '',
    },
    messageBody: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'pending',
      index: true,
    },
    providerMessageId: {
      type: String,
      default: '',
    },
    deliveryStatus: {
      type: String,
      default: '',
    },
    isSimulated: {
      type: Boolean,
      default: false,
    },
    errorMessage: {
      type: String,
      default: '',
    },
    retryCount: {
      type: Number,
      default: 0,
    },
    maxRetries: {
      type: Number,
      default: 3,
    },
    lastAttemptAt: {
      type: Date,
    },
    sentAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
