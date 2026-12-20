import mongoose from 'mongoose';
import {
  FarmerProfile,
  HARVEST_STATUSES,
  LISTING_TYPES,
  Order,
  Product,
  RESCUE_REASONS,
  Review,
} from '../models/index.js';
import { notifyHarvestStatusUpdated } from '../services/notificationService.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';
import { computeBatchCode } from '../utils/traceability.js';

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

export const isFlashRescueExpired = (product, now = new Date()) => {
  if (!product || product.listingType !== 'flash_rescue') return false;
  if (product.isRescueExpired) return true;
  if (!product.rescueExpiresAt) return true;
  return new Date(product.rescueExpiresAt) <= now;
};

const DEFAULT_CATEGORY_IMAGES = {
  vegetables:
    'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80',
  fruits:
    'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=800&q=80',
  grains:
    'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=800&q=80',
};

/**
 * Computes Haversine distance in kilometers between two lat/lng coordinates.
 */
function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Validates, deduplicates, and sorts bulk discount tiers ascending by minQty.
 */
function normalizeBulkDiscounts(tiers) {
  if (!Array.isArray(tiers)) return [];
  const seen = new Set();
  const normalized = [];
  for (const tier of tiers) {
    const minQty = Number(tier.minQty);
    const discountPercent = Number(tier.discountPercent);
    if (
      Number.isFinite(minQty) &&
      minQty >= 1 &&
      Number.isFinite(discountPercent) &&
      discountPercent >= 1 &&
      discountPercent <= 90 &&
      !seen.has(minQty)
    ) {
      seen.add(minQty);
      normalized.push({ minQty, discountPercent });
    }
  }
  return normalized.sort((a, b) => a.minQty - b.minQty);
}

/**
 * @desc    Browse marketplace products with filtering, search, sorting, and pagination
 * @route   GET /api/products
 * @access  Public
 */
export const getProducts = asyncHandler(async (req, res) => {
  const {
    q = '',
    category,
    listingType,
    isOrganic,
    inStock,
    verifiedOnly,
    farmerId,
    minPrice,
    maxPrice,
    sort = 'freshness',
    lat,
    lng,
    page = 1,
    limit = 12,
  } = req.query;

  const query = { isActive: true };

  if (category && ['vegetables', 'fruits', 'grains'].includes(category)) {
    query.category = category;
  }

  if (listingType && LISTING_TYPES.includes(listingType)) {
    query.listingType = listingType;
  }

  // Always auto-hide expired flash rescue listings from public marketplace results
  const now = new Date();
  query.$and = query.$and || [];
  query.$and.push({
    $or: [
      { listingType: { $ne: 'flash_rescue' } },
      {
        listingType: 'flash_rescue',
        rescueExpiresAt: { $gt: now },
        isRescueExpired: { $ne: true },
      },
    ],
  });

  if (isOrganic === 'true') {
    query.isOrganic = true;
  }

  if (inStock === 'true') {
    query.availableStock = { $gt: 0 };
  }

  if (farmerId && mongoose.Types.ObjectId.isValid(farmerId)) {
    query.farmerId = farmerId;
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    query.pricePerUnit = {};
    if (minPrice !== undefined && minPrice !== '') {
      query.pricePerUnit.$gte = Number(minPrice);
    }
    if (maxPrice !== undefined && maxPrice !== '') {
      query.pricePerUnit.$lte = Number(maxPrice);
    }
  }

  if (verifiedOnly === 'true') {
    const approvedProfiles = await FarmerProfile.find({ isApproved: true }).select('_id');
    query.farmerProfileId = { $in: approvedProfiles.map((p) => p._id) };
  }

  const trimmedQuery = q.trim();
  if (trimmedQuery) {
    const safeRegex = new RegExp(
      trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    const matchingFarms = await FarmerProfile.find({
      $or: [
        { farmName: safeRegex },
        { 'location.district': safeRegex },
        { 'location.state': safeRegex },
      ],
    }).select('_id');

    query.$or = [
      { name: safeRegex },
      { description: safeRegex },
      { farmerProfileId: { $in: matchingFarms.map((f) => f._id) } },
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));

  const userLat = lat !== undefined && lat !== '' ? Number(lat) : null;
  const userLng = lng !== undefined && lng !== '' ? Number(lng) : null;
  const hasUserCoords =
    userLat !== null &&
    userLng !== null &&
    Number.isFinite(userLat) &&
    Number.isFinite(userLng);

  // If sorting by distance with valid coordinates, compute distances across matching records
  if (sort === 'distance') {
    const allMatches = await Product.find(query)
      .populate('farmerId', 'name phone')
      .populate(
        'farmerProfileId',
        'farmName location isApproved rating totalReviews certifications'
      )
      .lean();

    const withDistance = allMatches.map((prod) => {
      const coords = prod.farmerProfileId?.location?.coordinates;
      let distanceKm = null;
      if (
        hasUserCoords &&
        coords &&
        Number.isFinite(coords.lat) &&
        Number.isFinite(coords.lng)
      ) {
        distanceKm = calculateDistanceKm(userLat, userLng, coords.lat, coords.lng);
      }
      return { ...prod, distanceKm };
    });

    withDistance.sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return new Date(b.harvestDate) - new Date(a.harvestDate);
    });

    const total = withDistance.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const paginated = withDistance.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    return sendSuccess(
      res,
      {
        products: paginated,
        pagination: { total, page: pageNum, limit: limitNum, totalPages },
      },
      'Products fetched successfully'
    );
  }

  const sortMap = {
    freshness: { harvestDate: -1, createdAt: -1 },
    price_asc: { pricePerUnit: 1, harvestDate: -1 },
    price_desc: { pricePerUnit: -1, harvestDate: -1 },
    rating: { rating: -1, totalReviews: -1, harvestDate: -1 },
  };
  const sortCriteria = sortMap[sort] || sortMap.freshness;

  const [total, rawProducts] = await Promise.all([
    Product.countDocuments(query),
    Product.find(query)
      .populate('farmerId', 'name phone')
      .populate(
        'farmerProfileId',
        'farmName location isApproved rating totalReviews certifications'
      )
      .sort(sortCriteria)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
  ]);

  const products = rawProducts.map((prod) => {
    const coords = prod.farmerProfileId?.location?.coordinates;
    let distanceKm = null;
    if (
      hasUserCoords &&
      coords &&
      Number.isFinite(coords.lat) &&
      Number.isFinite(coords.lng)
    ) {
      distanceKm = calculateDistanceKm(userLat, userLng, coords.lat, coords.lng);
    }
    return { ...prod, distanceKm };
  });

  const totalPages = Math.max(1, Math.ceil(total / limitNum));

  return sendSuccess(
    res,
    {
      products,
      pagination: { total, page: pageNum, limit: limitNum, totalPages },
    },
    'Products fetched successfully'
  );
});

/**
 * @desc    Get single product detail with farmer profile and reviews
 * @route   GET /api/products/:id
 * @access  Public
 */
export const getProductById = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid product ID', 400));
  }

  const product = await Product.findById(id)
    .populate('farmerId', 'name phone email')
    .populate(
      'farmerProfileId',
      'farmName bio location farmSizeAcres certifications isApproved rating totalReviews'
    )
    .lean();

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  const reviews = await Review.find({ productId: id })
    .populate('customerId', 'name')
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();

  const batchCode = computeBatchCode({
    productId: product._id,
    farmerId: product.farmerId?._id || product.farmerId,
    harvestDate: product.harvestDate,
  });

  return sendSuccess(
    res,
    {
      product: {
        ...product,
        batchCode,
        isExpired: isFlashRescueExpired(product),
      },
      reviews,
    },
    'Product details fetched successfully'
  );
});

/**
 * @desc    Public rescue impact metrics for Landing & community impact counter
 * @route   GET /api/products/impact/rescue-stats
 * @access  Public
 */
export const getRescueImpactStats = asyncHandler(async (req, res) => {
  const now = new Date();
  const [aggResult, activeFlashDealsCount] = await Promise.all([
    Order.aggregate([
      { $match: { status: 'Delivered', rescuedKg: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          rescuedKg: { $sum: '$rescuedKg' },
          rescueOrdersDelivered: { $sum: 1 },
        },
      },
    ]),
    Product.countDocuments({
      isActive: true,
      availableStock: { $gt: 0 },
      listingType: 'flash_rescue',
      rescueExpiresAt: { $gt: now },
      isRescueExpired: { $ne: true },
    }),
  ]);

  const rescuedKg = roundMoney(aggResult[0]?.rescuedKg || 0);
  const rescueOrdersDelivered = aggResult[0]?.rescueOrdersDelivered || 0;

  return sendSuccess(
    res,
    {
      rescuedKg,
      rescueOrdersDelivered,
      activeFlashDealsCount,
    },
    'Food rescue impact stats fetched'
  );
});

/**
 * @desc    Get all products belonging to the authenticated farmer
 * @route   GET /api/products/farmer/mine
 * @access  Private (Farmer)
 */
export const getMyProducts = asyncHandler(async (req, res) => {
  const rawProducts = await Product.find({ farmerId: req.user._id })
    .sort({ updatedAt: -1 })
    .lean();

  const now = new Date();
  const products = rawProducts.map((p) => ({
    ...p,
    isExpired: isFlashRescueExpired(p, now),
  }));

  const summary = {
    total: products.length,
    active: products.filter((p) => p.isActive).length,
    lowStock: products.filter(
      (p) => p.isActive && p.availableStock > 0 && p.availableStock <= 15
    ).length,
    outOfStock: products.filter((p) => p.availableStock === 0).length,
  };

  return sendSuccess(
    res,
    { products, summary },
    'Farmer products fetched successfully'
  );
});

/**
 * @desc    Create a new product listing
 * @route   POST /api/products
 * @access  Private (Farmer)
 */
export const createProduct = asyncHandler(async (req, res, next) => {
  const farmerProfile =
    req.farmerProfile || (await FarmerProfile.findOne({ userId: req.user._id }));

  if (!farmerProfile) {
    return next(
      new AppError('Farmer profile not found. Complete your farm profile first.', 400)
    );
  }

  const {
    name,
    category,
    pricePerUnit,
    unit,
    availableStock,
    minOrderQty = 1,
    images,
    harvestDate,
    isOrganic = false,
    description = '',
    bulkDiscounts = [],
    isActive = true,
    listingType = 'ready',
    expectedHarvestDate,
    reservationDepositPercent = 25,
    harvestStatus = 'scheduled',
    originalPrice,
    rescueDiscountPercent,
    rescueExpiresAt,
    rescueDurationHours = 24,
    rescueReason = '',
  } = req.body;

  if (!LISTING_TYPES.includes(listingType)) {
    return next(new AppError('Invalid listingType specified.', 400));
  }

  let parsedExpectedHarvest = expectedHarvestDate ? new Date(expectedHarvestDate) : null;
  if (listingType === 'pre_harvest') {
    if (!parsedExpectedHarvest || Number.isNaN(parsedExpectedHarvest.getTime())) {
      return next(
        new AppError(
          'Expected harvest date is required for pre-harvest crop reservations.',
          400
        )
      );
    }
    const depositPct = Number(reservationDepositPercent);
    if (!Number.isFinite(depositPct) || depositPct < 10 || depositPct > 100) {
      return next(
        new AppError('Reservation deposit percentage must be between 10% and 100%.', 400)
      );
    }
  }

  const effectiveHarvestDate = harvestDate
    ? new Date(harvestDate)
    : parsedExpectedHarvest || new Date();

  let finalPricePerUnit = Number(pricePerUnit);
  let finalOriginalPrice = null;
  let finalRescueDiscount = 0;
  let finalRescueExpiresAt = null;
  let finalRescueReason = '';
  let finalIsRescueExpired = false;

  if (
    listingType !== 'flash_rescue' &&
    (!Number.isFinite(finalPricePerUnit) || finalPricePerUnit <= 0)
  ) {
    return next(new AppError('Price per unit must be greater than 0.', 400));
  }

  if (listingType === 'flash_rescue') {
    if (!RESCUE_REASONS.includes(rescueReason)) {
      return next(
        new AppError(
          `Rescue reason must be one of: ${RESCUE_REASONS.join(', ')}`,
          400
        )
      );
    }
    const origNum = Number(originalPrice);
    if (!Number.isFinite(origNum) || origNum <= 0) {
      return next(
        new AppError('Original price greater than 0 is required for flash rescue deals.', 400)
      );
    }
    finalOriginalPrice = roundMoney(origNum);

    if (
      rescueDiscountPercent !== undefined &&
      rescueDiscountPercent !== '' &&
      rescueDiscountPercent !== null
    ) {
      const pct = Number(rescueDiscountPercent);
      if (!Number.isFinite(pct) || pct < 1 || pct > 90) {
        return next(
          new AppError('Rescue discount percentage must be between 1% and 90%.', 400)
        );
      }
      finalRescueDiscount = roundMoney(pct);
      if (!Number.isFinite(finalPricePerUnit) || finalPricePerUnit <= 0) {
        finalPricePerUnit = roundMoney(finalOriginalPrice * (1 - pct / 100));
      }
    } else if (Number.isFinite(finalPricePerUnit) && finalPricePerUnit > 0) {
      finalRescueDiscount = Math.min(
        90,
        Math.max(
          1,
          Math.round(((finalOriginalPrice - finalPricePerUnit) / finalOriginalPrice) * 100)
        )
      );
    } else {
      finalRescueDiscount = 40;
      finalPricePerUnit = roundMoney(finalOriginalPrice * 0.6);
    }

    if (finalPricePerUnit >= finalOriginalPrice) {
      return next(
        new AppError('Discounted rescue price must be lower than original price.', 400)
      );
    }

    if (rescueExpiresAt) {
      const parsedExp = new Date(rescueExpiresAt);
      if (Number.isNaN(parsedExp.getTime())) {
        return next(new AppError('Please provide a valid rescue expiration timestamp.', 400));
      }
      finalRescueExpiresAt = parsedExp;
    } else {
      const hours = Math.max(1, Number(rescueDurationHours) || 24);
      const anchor = Math.max(Date.now(), effectiveHarvestDate.getTime());
      finalRescueExpiresAt = new Date(anchor + hours * 60 * 60 * 1000);
    }

    finalRescueReason = rescueReason;
    finalIsRescueExpired = finalRescueExpiresAt <= new Date();
  }

  const cleanedImages = Array.isArray(images)
    ? images.map((url) => String(url).trim()).filter(Boolean)
    : [];

  if (cleanedImages.length === 0) {
    cleanedImages.push(
      DEFAULT_CATEGORY_IMAGES[category] || DEFAULT_CATEGORY_IMAGES.vegetables
    );
  }

  const product = await Product.create({
    farmerId: req.user._id,
    farmerProfileId: farmerProfile._id,
    name,
    category,
    pricePerUnit: finalPricePerUnit,
    unit,
    availableStock: Number(availableStock),
    minOrderQty: Number(minOrderQty) || 1,
    images: cleanedImages,
    harvestDate: effectiveHarvestDate,
    isOrganic: Boolean(isOrganic),
    description,
    bulkDiscounts: normalizeBulkDiscounts(bulkDiscounts),
    isActive: Boolean(isActive),
    listingType,
    expectedHarvestDate:
      listingType === 'pre_harvest' ? parsedExpectedHarvest : null,
    reservationDepositPercent:
      listingType === 'pre_harvest' ? Number(reservationDepositPercent) || 25 : 25,
    reservedStock: 0,
    harvestStatus:
      listingType === 'pre_harvest' && HARVEST_STATUSES.includes(harvestStatus)
        ? harvestStatus
        : 'scheduled',
    originalPrice: finalOriginalPrice,
    rescueDiscountPercent: finalRescueDiscount,
    rescueExpiresAt: finalRescueExpiresAt,
    rescueReason: finalRescueReason,
    isRescueExpired: finalIsRescueExpired,
  });

  const populated = await Product.findById(product._id)
    .populate('farmerProfileId', 'farmName location isApproved rating')
    .lean();

  return sendSuccess(
    res,
    { product: populated },
    'Product listed successfully',
    201
  );
});

/**
 * @desc    Update an existing product owned by the authenticated farmer
 * @route   PUT /api/products/:id
 * @access  Private (Farmer owner)
 */
export const updateProduct = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid product ID', 400));
  }

  const product = await Product.findById(id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  if (product.farmerId.toString() !== req.user._id.toString()) {
    return next(
      new AppError('You do not have permission to edit this product listing.', 403)
    );
  }

  const allowedFields = [
    'name',
    'category',
    'pricePerUnit',
    'unit',
    'availableStock',
    'minOrderQty',
    'harvestDate',
    'isOrganic',
    'description',
    'isActive',
    'listingType',
    'expectedHarvestDate',
    'reservationDepositPercent',
    'harvestStatus',
    'originalPrice',
    'rescueDiscountPercent',
    'rescueExpiresAt',
    'rescueReason',
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      if (
        field === 'harvestDate' ||
        field === 'expectedHarvestDate' ||
        field === 'rescueExpiresAt'
      ) {
        product[field] = req.body[field] ? new Date(req.body[field]) : null;
      } else {
        product[field] = req.body[field];
      }
    }
  }
  if (product.listingType === 'flash_rescue') {
    product.isRescueExpired =
      !product.rescueExpiresAt || new Date(product.rescueExpiresAt) <= new Date();
  }

  if (req.body.images !== undefined) {
    const cleanedImages = Array.isArray(req.body.images)
      ? req.body.images.map((url) => String(url).trim()).filter(Boolean)
      : [];
    product.images =
      cleanedImages.length > 0
        ? cleanedImages
        : [
            DEFAULT_CATEGORY_IMAGES[product.category] ||
              DEFAULT_CATEGORY_IMAGES.vegetables,
          ];
  }

  if (req.body.bulkDiscounts !== undefined) {
    product.bulkDiscounts = normalizeBulkDiscounts(req.body.bulkDiscounts);
  }

  await product.save();

  const populated = await Product.findById(product._id)
    .populate('farmerProfileId', 'farmName location isApproved rating')
    .lean();

  return sendSuccess(
    res,
    { product: populated },
    'Product updated successfully'
  );
});

/**
 * @desc    Delete (or archive if referenced by existing orders) a farmer's product
 * @route   DELETE /api/products/:id
 * @access  Private (Farmer owner)
 */
export const deleteProduct = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid product ID', 400));
  }

  const product = await Product.findById(id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  if (product.farmerId.toString() !== req.user._id.toString()) {
    return next(
      new AppError('You do not have permission to delete this product listing.', 403)
    );
  }

  const existingOrderRef = await Order.exists({ 'items.productId': id });
  if (existingOrderRef) {
    product.isActive = false;
    await product.save();
    return sendSuccess(
      res,
      { archived: true, id },
      'Product has existing order history and was archived from the marketplace.'
    );
  }

  await Product.findByIdAndDelete(id);

  return sendSuccess(
    res,
    { deleted: true, id },
    'Product removed successfully'
  );
});

/**
 * @desc    Update harvest stage for a farmer's pre-harvest reservation listing
 * @route   PATCH /api/products/:id/harvest-status
 * @access  Private (Farmer owner)
 */
export const updateHarvestStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { harvestStatus, expectedHarvestDate, note = '' } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid product ID', 400));
  }

  if (!HARVEST_STATUSES.includes(harvestStatus)) {
    return next(
      new AppError(
        `Harvest status must be one of: ${HARVEST_STATUSES.join(', ')}`,
        400
      )
    );
  }

  const product = await Product.findById(id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  if (product.farmerId.toString() !== req.user._id.toString()) {
    return next(
      new AppError('You do not have permission to update this harvest status.', 403)
    );
  }

  if (product.listingType !== 'pre_harvest') {
    return next(
      new AppError(
        'Harvest status updates are only supported for pre-harvest crop reservations.',
        400
      )
    );
  }

  product.harvestStatus = harvestStatus;
  if (expectedHarvestDate) {
    const parsed = new Date(expectedHarvestDate);
    if (!Number.isNaN(parsed.getTime())) {
      product.expectedHarvestDate = parsed;
      product.harvestDate = parsed;
    }
  }
  await product.save();

  // Notify buyers holding active reservations on this crop (non-blocking)
  try {
    const [farmProfile, activeOrders] = await Promise.all([
      FarmerProfile.findOne({ userId: product.farmerId }).select('farmName').lean(),
      Order.find({
        'items.productId': product._id,
        status: { $nin: ['Cancelled', 'Delivered'] },
      })
        .populate('customerId', 'name phone email whatsappSandboxJoined')
        .lean(),
    ]);

    if (activeOrders.length > 0) {
      await notifyHarvestStatusUpdated({
        product,
        farmName: farmProfile?.farmName || 'FarmDirect Grower',
        orders: activeOrders,
        harvestStatus,
        note,
      });
    }
  } catch (notifyErr) {
    console.error('Harvest status notification failed (non-blocking):', notifyErr.message);
  }

  const populated = await Product.findById(product._id)
    .populate('farmerProfileId', 'farmName location isApproved rating')
    .lean();

  return sendSuccess(
    res,
    { product: populated },
    `Harvest progress updated to "${harvestStatus.replace(/_/g, ' ')}"`
  );
});
