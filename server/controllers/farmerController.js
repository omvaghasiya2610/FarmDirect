import mongoose from 'mongoose';
import {
  BulkRequest,
  FarmerProfile,
  Order,
  Product,
  Review,
} from '../models/index.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

/**
 * @desc    List farmers on the platform (with optional verified filter)
 * @route   GET /api/farmers
 * @access  Public
 */
export const getFarmers = asyncHandler(async (req, res) => {
  const { verifiedOnly, q = '' } = req.query;
  const query = {};

  if (verifiedOnly === 'true') {
    query.isApproved = true;
  }

  if (q.trim()) {
    const safeRegex = new RegExp(
      q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    query.$or = [
      { farmName: safeRegex },
      { 'location.district': safeRegex },
      { 'location.state': safeRegex },
    ];
  }

  const farmers = await FarmerProfile.find(query)
    .populate('userId', 'name')
    .sort({ isApproved: -1, rating: -1 })
    .lean();

  return sendSuccess(res, { farmers }, 'Farmers fetched successfully');
});

/**
 * @desc    Get Farmer Dashboard analytics, charts, orders, low-stock alerts, and payout history
 * @route   GET /api/farmers/dashboard/analytics
 * @access  Private (Farmer)
 */
export const getFarmerDashboardAnalytics = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [farmerProfile, products, orders, pendingBulkCount] = await Promise.all([
    FarmerProfile.findOne({ userId: farmerId }).lean(),
    Product.find({ farmerId }).sort({ availableStock: 1 }).lean(),
    Order.find({ farmerId })
      .populate('customerId', 'name businessName phone')
      .sort({ createdAt: -1 })
      .lean(),
    BulkRequest.countDocuments({
      farmerId,
      status: { $in: ['pending', 'countered'] },
    }),
  ]);

  const nonCancelledOrders = orders.filter((o) => o.status !== 'Cancelled');

  // KPI Cards
  const totalSales = roundMoney(
    nonCancelledOrders.reduce((sum, o) => sum + (o.totals?.grandTotal || 0), 0)
  );
  const thisMonthEarnings = roundMoney(
    nonCancelledOrders
      .filter((o) => new Date(o.createdAt) >= startOfMonth)
      .reduce((sum, o) => sum + (o.totals?.farmerPayoutAmount || 0), 0)
  );
  const totalNetEarnings = roundMoney(
    nonCancelledOrders.reduce(
      (sum, o) => sum + (o.totals?.farmerPayoutAmount || 0),
      0
    )
  );
  const settledEarnings = roundMoney(
    nonCancelledOrders
      .filter((o) => o.status === 'Delivered' || o.payment?.status === 'paid')
      .reduce((sum, o) => sum + (o.totals?.farmerPayoutAmount || 0), 0)
  );

  const pendingOrdersCount = orders.filter((o) =>
    ['Placed', 'Confirmed', 'Packed', 'Out for Delivery'].includes(o.status)
  ).length;

  const lowStockProducts = products.filter(
    (p) => p.isActive && p.availableStock <= 15
  );

  // Chart 1: Monthly Sales Trend (last 6 months)
  const monthBuckets = [];
  const bucketMap = new Map();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', {
      month: 'short',
      year: '2-digit',
    });
    const bucket = { key, month: label, sales: 0, earnings: 0, orderCount: 0 };
    monthBuckets.push(bucket);
    bucketMap.set(key, bucket);
  }

  for (const order of nonCancelledOrders) {
    const d = new Date(order.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.sales = roundMoney(bucket.sales + (order.totals?.grandTotal || 0));
      bucket.earnings = roundMoney(
        bucket.earnings + (order.totals?.farmerPayoutAmount || 0)
      );
      bucket.orderCount += 1;
    }
  }

  // Chart 2 & 3: Top-Selling Products & Earnings by Category
  const productPerfMap = new Map();
  const categoryMap = new Map([
    ['vegetables', 0],
    ['fruits', 0],
    ['grains', 0],
  ]);

  for (const order of nonCancelledOrders) {
    for (const item of order.items || []) {
      const catKey = item.category || 'vegetables';
      categoryMap.set(
        catKey,
        roundMoney((categoryMap.get(catKey) || 0) + (item.subtotal || 0))
      );

      const prodKey = item.productId?.toString() || item.name;
      const existing = productPerfMap.get(prodKey) || {
        productId: prodKey,
        name: item.name,
        unit: item.unit,
        revenue: 0,
        quantitySold: 0,
      };
      existing.revenue = roundMoney(existing.revenue + (item.subtotal || 0));
      existing.quantitySold += item.quantity || 0;
      productPerfMap.set(prodKey, existing);
    }
  }

  const topSellingProducts = [...productPerfMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const earningsByCategory = [...categoryMap.entries()]
    .map(([category, revenue]) => ({
      category: category.charAt(0).toUpperCase() + category.slice(1),
      revenue,
    }))
    .filter((entry) => entry.revenue > 0);

  // Payout History from all non-cancelled / refunded orders
  const payoutHistory = orders.slice(0, 30).map((o) => ({
    orderId: o._id,
    orderNumber: o.orderNumber,
    date: o.createdAt,
    buyerName: o.customerId?.businessName || o.customerId?.name || 'Customer',
    orderStatus: o.status,
    paymentMethod: o.payment?.method || 'cod',
    paymentStatus: o.payment?.status || 'pending',
    grossAmount: o.totals?.grandTotal || 0,
    commissionPercent: o.totals?.platformCommissionPercent || 5,
    commissionAmount: o.totals?.platformCommissionAmount || 0,
    farmerPayoutAmount: o.totals?.farmerPayoutAmount || 0,
  }));

  return sendSuccess(
    res,
    {
      farmerProfile,
      cards: {
        totalSales,
        totalOrders: nonCancelledOrders.length,
        thisMonthEarnings,
        totalNetEarnings,
        settledEarnings,
        pendingOrders: pendingOrdersCount,
        lowStockCount: lowStockProducts.length,
        pendingBulkQuotes: pendingBulkCount,
      },
      lowStockAlerts: lowStockProducts.map((p) => ({
        _id: p._id,
        name: p.name,
        availableStock: p.availableStock,
        unit: p.unit,
        category: p.category,
      })),
      charts: {
        monthlySalesTrend: monthBuckets,
        topSellingProducts,
        earningsByCategory,
      },
      recentOrders: orders.slice(0, 25),
      payoutHistory,
    },
    'Farmer analytics loaded successfully'
  );
});

/**
 * @desc    Get public farmer profile, active products, and customer reviews
 * @route   GET /api/farmers/:id
 * @access  Public
 * @note    Accepts either FarmerProfile._id or Farmer User._id
 */
export const getFarmerPublicProfile = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid farmer ID', 400));
  }

  const farmerProfile = await FarmerProfile.findOne({
    $or: [{ _id: id }, { userId: id }],
  })
    .populate('userId', 'name phone createdAt')
    .lean();

  if (!farmerProfile) {
    return next(new AppError('Farmer profile not found', 404));
  }

  const farmerUserId = farmerProfile.userId?._id || farmerProfile.userId;

  const [products, reviews] = await Promise.all([
    Product.find({ farmerId: farmerUserId, isActive: true })
      .populate('farmerProfileId', 'farmName location isApproved rating')
      .sort({ harvestDate: -1 })
      .lean(),
    Review.find({ farmerId: farmerUserId })
      .populate('customerId', 'name')
      .populate('productId', 'name')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  return sendSuccess(
    res,
    { farmerProfile, products, reviews },
    'Farmer storefront loaded successfully'
  );
});
