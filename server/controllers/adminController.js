import mongoose from 'mongoose';
import {
  BulkRequest,
  FarmerProfile,
  Notification,
  Order,
  Product,
  User,
} from '../models/index.js';
import { sendWhatsAppNotification } from '../services/notificationService.js';
import { getRazorpayCredentialsStatus } from '../services/paymentService.js';
import { isTwilioConfigured } from '../services/whatsappProvider.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

/**
 * @desc    Platform-wide summary metrics for Admin Dashboard
 * @route   GET /api/admin/overview
 * @access  Private (Admin)
 */
export const getAdminOverview = asyncHandler(async (req, res) => {
  const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [
    userRoleCounts,
    currentlySignedInCount,
    activeLast30MinCount,
    loggedInTodayCount,
    farmerApprovalCounts,
    productsCount,
    orders,
    bulkRequestsCount,
    notifCounts,
  ] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    User.countDocuments({ isSignedIn: true }),
    User.countDocuments({ lastActiveAt: { $gte: thirtyMinsAgo } }),
    User.countDocuments({ lastLoginAt: { $gte: startOfToday } }),
    FarmerProfile.aggregate([
      { $group: { _id: '$approvalStatus', count: { $sum: 1 } } },
    ]),
    Product.countDocuments({ isActive: true }),
    Order.find({}).select('status payment totals rescuedKg').lean(),
    BulkRequest.countDocuments({}),
    Notification.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const roles = { customer: 0, farmer: 0, restaurant: 0, admin: 0 };
  for (const row of userRoleCounts) roles[row._id] = row.count;

  const farmerStatus = { pending: 0, approved: 0, rejected: 0 };
  for (const row of farmerApprovalCounts) farmerStatus[row._id] = row.count;

  const nonCancelled = orders.filter((o) => o.status !== 'Cancelled');
  const grossVolume = roundMoney(
    nonCancelled.reduce((s, o) => s + (o.totals?.grandTotal || 0), 0)
  );
  const totalCommission = roundMoney(
    nonCancelled.reduce(
      (s, o) => s + (o.totals?.platformCommissionAmount || 0),
      0
    )
  );
  const totalFarmerPayouts = roundMoney(
    nonCancelled.reduce((s, o) => s + (o.totals?.farmerPayoutAmount || 0), 0)
  );
  const activeOrders = orders.filter(
    (o) => !['Delivered', 'Cancelled'].includes(o.status)
  ).length;
  const deliveredRescueOrders = orders.filter(
    (o) => o.status === 'Delivered' && Number(o.rescuedKg) > 0
  );
  const totalRescuedKg = roundMoney(
    deliveredRescueOrders.reduce((s, o) => s + (o.rescuedKg || 0), 0)
  );
  const activeFlashDealsCount = await Product.countDocuments({
    isActive: true,
    availableStock: { $gt: 0 },
    listingType: 'flash_rescue',
    rescueExpiresAt: { $gt: new Date() },
    isRescueExpired: { $ne: true },
  });

  const paidOnlineOrders = orders.filter(
    (o) => o.payment?.method === 'razorpay' && o.payment?.status === 'paid'
  );
  const simulatedPaymentsTotal = roundMoney(
    paidOnlineOrders.reduce((s, o) => s + (o.totals?.grandTotal || 0), 0)
  );
  const failedPaymentsCount = orders.filter(
    (o) => o.payment?.status === 'failed'
  ).length;
  const cancelledPaymentsCount = orders.filter(
    (o) => o.payment?.status === 'cancelled'
  ).length;

  const notifications = { sent: 0, failed: 0, pending: 0, disabled: 0 };
  for (const row of notifCounts) notifications[row._id] = row.count;

  const rzpStatus = getRazorpayCredentialsStatus();
  const razorpayConfigured = rzpStatus.configured;

  return sendSuccess(
    res,
    {
      users: {
        total:
          roles.customer + roles.farmer + roles.restaurant + roles.admin,
        currentlySignedIn: currentlySignedInCount,
        activeLast30Min: activeLast30MinCount,
        loggedInToday: loggedInTodayCount,
        ...roles,
      },
      farmers: farmerStatus,
      productsCount,
      orders: {
        total: orders.length,
        active: activeOrders,
        delivered: orders.filter((o) => o.status === 'Delivered').length,
        cancelled: orders.filter((o) => o.status === 'Cancelled').length,
      },
      impact: {
        rescuedKg: totalRescuedKg,
        rescueOrdersDelivered: deliveredRescueOrders.length,
        activeFlashDealsCount,
      },
      financials: {
        grossVolume,
        totalCommission,
        totalFarmerPayouts,
        simulatedPaymentsTotal,
        simulatedPaymentsCount: paidOnlineOrders.length,
        failedPaymentsCount,
        cancelledPaymentsCount,
      },
      bulkRequestsCount,
      notifications,
      integrations: {
        whatsappLive: isTwilioConfigured(),
        whatsappEnabled: process.env.ENABLE_WHATSAPP_NOTIFICATIONS === 'true',
        razorpayConfigured,
        razorpayError: rzpStatus.configured ? '' : rzpStatus.reason,
        razorpayMode: razorpayConfigured ? 'razorpay_test' : 'unavailable',
        razorpayLiveMoney: false,
      },
    },
    'Admin overview fetched successfully'
  );
});

/**
 * @desc    List all farmer profiles for Admin review & approval
 * @route   GET /api/admin/farmers
 * @access  Private (Admin)
 */
export const getAdminFarmers = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = {};
  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    query.approvalStatus = status;
  }

  const farmers = await FarmerProfile.find(query)
    .populate('userId', 'name email phone isActive createdAt')
    .populate('approvedBy', 'name email')
    .sort({ approvalStatus: 1, createdAt: -1 })
    .lean();

  return sendSuccess(res, { farmers }, 'Farmer profiles fetched successfully');
});

/**
 * @desc    Approve or reject a farmer profile
 * @route   PATCH /api/admin/farmers/:id/approval
 * @access  Private (Admin)
 */
export const updateFarmerApproval = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action, rejectionReason = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid farmer profile ID', 400));
  }

  const profile = await FarmerProfile.findById(id).populate(
    'userId',
    'name phone email'
  );
  if (!profile) {
    return next(new AppError('Farmer profile not found', 404));
  }

  if (action === 'approve') {
    profile.isApproved = true;
    profile.approvalStatus = 'approved';
    profile.approvedBy = req.user._id;
    profile.approvedAt = new Date();
    profile.rejectionReason = '';
  } else if (action === 'reject') {
    profile.isApproved = false;
    profile.approvalStatus = 'rejected';
    profile.rejectionReason =
      rejectionReason.trim() || 'Verification details need review.';
  } else {
    return next(new AppError('Action must be approve or reject.', 400));
  }

  await profile.save();

  // Notify farmer via WhatsApp (non-blocking)
  try {
    if (profile.userId?._id) {
      await sendWhatsAppNotification({
        recipientId: profile.userId._id,
        phone: profile.userId.phone,
        eventType: 'farmer_approved',
        templateName:
          action === 'approve' ? 'farmer_verified' : 'farmer_rejected',
        messageBody:
          action === 'approve'
            ? `✅ *FarmDirect Verification Complete!*\nCongratulations ${profile.userId.name}, your farm *${profile.farmName}* is now Verified on FarmDirect.`
            : `⚠️ *FarmDirect Verification Update*\nYour farm *${profile.farmName}* requires attention: ${profile.rejectionReason}`,
      });
    }
  } catch (err) {
    console.error('Farmer approval WhatsApp alert failed:', err.message);
  }

  return sendSuccess(
    res,
    { farmerProfile: profile },
    action === 'approve'
      ? `${profile.farmName} approved as a Verified Farm`
      : `${profile.farmName} marked as rejected`
  );
});

/**
 * @desc    Monitor all platform orders with status/payment/search filters
 * @route   GET /api/admin/orders
 * @access  Private (Admin)
 */
export const getAdminOrders = asyncHandler(async (req, res) => {
  const { status, paymentStatus, q = '' } = req.query;
  const query = {};
  if (status) query.status = status;
  if (paymentStatus) query['payment.status'] = paymentStatus;
  if (q.trim()) {
    query.orderNumber = new RegExp(
      q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
  }

  const orders = await Order.find(query)
    .populate('customerId', 'name email phone businessName role')
    .populate('farmerId', 'name email phone')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  const farmerIds = [
    ...new Set(orders.map((o) => o.farmerId?._id?.toString()).filter(Boolean)),
  ];
  const profiles = await FarmerProfile.find({ userId: { $in: farmerIds } })
    .select('userId farmName')
    .lean();
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p.farmName]));

  const enriched = orders.map((o) => ({
    ...o,
    farmName: profileMap.get(o.farmerId?._id?.toString()) || o.farmerId?.name,
  }));

  return sendSuccess(res, { orders: enriched }, 'Orders fetched successfully');
});

/**
 * @desc    List users for Admin supervision
 * @route   GET /api/admin/users
 * @access  Private (Admin)
 */
export const getAdminUsers = asyncHandler(async (req, res) => {
  const { role, signedInOnly } = req.query;
  const query = {};
  if (role && ['customer', 'farmer', 'restaurant', 'admin'].includes(role)) {
    query.role = role;
  }
  if (signedInOnly === 'true') {
    query.isSignedIn = true;
  }

  const users = await User.find(query)
    .sort({ isSignedIn: -1, lastActiveAt: -1, createdAt: -1 })
    .limit(100)
    .lean();
  return sendSuccess(res, { users }, 'Users fetched successfully');
});

/**
 * @desc    Activate or deactivate a non-admin user account
 * @route   PATCH /api/admin/users/:id/toggle-active
 * @access  Private (Admin)
 */
export const toggleUserActive = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid user ID', 400));
  }

  const user = await User.findById(id);
  if (!user) {
    return next(new AppError('User not found', 404));
  }

  if (user.role === 'admin') {
    return next(new AppError('Admin accounts cannot be deactivated here.', 403));
  }

  user.isActive = !user.isActive;
  await user.save();

  return sendSuccess(
    res,
    { user },
    user.isActive ? 'User account activated' : 'User account suspended'
  );
});

/**
 * @desc    List platform-wide WhatsApp notification audit logs for Admin
 * @route   GET /api/admin/notifications
 * @access  Private (Admin)
 */
export const getAdminNotifications = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = {};
  if (status && ['sent', 'failed', 'pending', 'disabled'].includes(status)) {
    query.status = status;
  }

  const notifications = await Notification.find(query)
    .populate('recipientId', 'name email phone role businessName')
    .populate('orderId', 'orderNumber status payment.status')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return sendSuccess(
    res,
    { notifications },
    'Notification logs fetched successfully'
  );
});
