import mongoose from 'mongoose';
import { Notification } from '../models/index.js';
import { attemptNotificationDelivery } from '../services/notificationService.js';
import {
  getTwilioConfigDiagnostic,
  isTwilioConfigured,
} from '../services/whatsappProvider.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';

/**
 * @desc    Get logged WhatsApp/in-app notifications for the current user
 * @route   GET /api/notifications/my
 * @access  Private
 */
export const getMyNotifications = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = { recipientId: req.user._id };
  if (status && ['pending', 'sent', 'failed', 'disabled'].includes(status)) {
    query.status = status;
  }

  const [notifications, counts] = await Promise.all([
    Notification.find(query)
      .populate('orderId', 'orderNumber status')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Notification.aggregate([
      { $match: { recipientId: req.user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const summary = { sent: 0, failed: 0, pending: 0, disabled: 0 };
  for (const row of counts) {
    summary[row._id] = row.count;
  }

  return sendSuccess(
    res,
    {
      notifications,
      summary,
      isLiveTwilioConfigured: isTwilioConfigured(),
      whatsappDiagnostic: getTwilioConfigDiagnostic(),
      whatsappEnabled: process.env.ENABLE_WHATSAPP_NOTIFICATIONS === 'true',
      sandboxFrom:
        process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
    },
    'Notifications fetched successfully'
  );
});

/**
 * @desc    Retry sending a failed notification
 * @route   POST /api/notifications/:id/retry
 * @access  Private
 */
export const retryNotification = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid notification ID', 400));
  }

  const notification = await Notification.findById(id);
  if (!notification) {
    return next(new AppError('Notification not found', 404));
  }

  if (
    notification.recipientId.toString() !== req.user._id.toString() &&
    req.user.role !== 'admin'
  ) {
    return next(new AppError('Not authorized to retry this notification', 403));
  }

  const updated = await attemptNotificationDelivery(notification, {
    sandboxJoined: Boolean(req.user?.whatsappSandboxJoined),
  });

  return sendSuccess(
    res,
    { notification: updated },
    updated.status === 'sent'
      ? 'Notification delivered on retry'
      : 'Retry attempted; delivery failed'
  );
});
