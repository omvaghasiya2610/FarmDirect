import express from 'express';
import { body } from 'express-validator';
import {
  createProduct,
  deleteProduct,
  getMyProducts,
  getProductById,
  getProducts,
  getRescueImpactStats,
  updateHarvestStatus,
  updateProduct,
} from '../controllers/productController.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  HARVEST_STATUSES,
  LISTING_TYPES,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  RESCUE_REASONS,
} from '../models/index.js';

const router = express.Router();

const createProductValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required')
    .isLength({ max: 120 })
    .withMessage('Product name cannot exceed 120 characters'),
  body('category')
    .isIn(PRODUCT_CATEGORIES)
    .withMessage(`Category must be one of: ${PRODUCT_CATEGORIES.join(', ')}`),
  body('pricePerUnit')
    .optional({ nullable: true })
    .isFloat({ gt: 0 })
    .withMessage('Price per unit must be greater than 0'),
  body('unit')
    .isIn(PRODUCT_UNITS)
    .withMessage(`Unit must be one of: ${PRODUCT_UNITS.join(', ')}`),
  body('availableStock')
    .isFloat({ min: 0 })
    .withMessage('Available stock cannot be negative'),
  body('minOrderQty')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Minimum order quantity must be at least 1'),
  body('harvestDate')
    .optional()
    .isISO8601()
    .withMessage('Please provide a valid harvest date'),
  body('listingType')
    .optional()
    .isIn(LISTING_TYPES)
    .withMessage(`Listing type must be one of: ${LISTING_TYPES.join(', ')}`),
  body('expectedHarvestDate')
    .optional({ nullable: true })
    .isISO8601()
    .withMessage('Please provide a valid expected harvest date'),
  body('reservationDepositPercent')
    .optional()
    .isFloat({ min: 10, max: 100 })
    .withMessage('Reservation deposit must be between 10% and 100%'),
  body('harvestStatus')
    .optional()
    .isIn(HARVEST_STATUSES)
    .withMessage(`Harvest status must be one of: ${HARVEST_STATUSES.join(', ')}`),
  body('rescueReason')
    .optional({ nullable: true })
    .isIn([...RESCUE_REASONS, ''])
    .withMessage(`Rescue reason must be one of: ${RESCUE_REASONS.join(', ')}`),
  body('rescueDiscountPercent')
    .optional({ nullable: true })
    .isFloat({ min: 0, max: 90 })
    .withMessage('Rescue discount must be between 0% and 90%'),
  body('isOrganic')
    .optional()
    .isBoolean()
    .withMessage('Organic flag must be true or false'),
  body('bulkDiscounts')
    .optional()
    .isArray()
    .withMessage('Bulk discounts must be an array'),
  body('bulkDiscounts.*.minQty')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Bulk tier minimum quantity must be at least 1'),
  body('bulkDiscounts.*.discountPercent')
    .optional()
    .isFloat({ min: 1, max: 90 })
    .withMessage('Bulk discount percentage must be between 1% and 90%'),
];

const updateProductValidation = [
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Product name cannot be empty')
    .isLength({ max: 120 }),
  body('category')
    .optional()
    .isIn(PRODUCT_CATEGORIES)
    .withMessage(`Category must be one of: ${PRODUCT_CATEGORIES.join(', ')}`),
  body('pricePerUnit')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('Price per unit must be greater than 0'),
  body('unit')
    .optional()
    .isIn(PRODUCT_UNITS)
    .withMessage(`Unit must be one of: ${PRODUCT_UNITS.join(', ')}`),
  body('availableStock')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Available stock cannot be negative'),
  body('minOrderQty')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Minimum order quantity must be at least 1'),
  body('harvestDate')
    .optional()
    .isISO8601()
    .withMessage('Please provide a valid harvest date'),
];

// Protected farmer and public routes must appear before /:id
router.get('/farmer/mine', protect, restrictTo('farmer'), getMyProducts);
router.get('/impact/rescue-stats', getRescueImpactStats);

// Public marketplace routes
router.get('/', getProducts);
router.get('/:id', getProductById);

// Farmer CRUD routes
router.post(
  '/',
  protect,
  restrictTo('farmer'),
  createProductValidation,
  validateRequest,
  createProduct
);
router.put(
  '/:id',
  protect,
  restrictTo('farmer'),
  updateProductValidation,
  validateRequest,
  updateProduct
);
router.patch(
  '/:id/harvest-status',
  protect,
  restrictTo('farmer'),
  [
    body('harvestStatus')
      .isIn(HARVEST_STATUSES)
      .withMessage(`Harvest status must be one of: ${HARVEST_STATUSES.join(', ')}`),
  ],
  validateRequest,
  updateHarvestStatus
);
router.delete('/:id', protect, restrictTo('farmer'), deleteProduct);

export default router;
