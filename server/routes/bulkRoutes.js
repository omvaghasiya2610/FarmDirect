import express from 'express';
import { body } from 'express-validator';
import {
  buyerBulkAction,
  convertBulkRequestToOrder,
  createBulkRequest,
  getFarmerBulkRequests,
  getMyBulkRequests,
  respondToBulkRequest,
} from '../controllers/bulkController.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { withIdempotency } from '../middleware/idempotency.js';
import { validateRequest } from '../middleware/validate.js';
import { RECURRING_FREQUENCIES } from '../models/index.js';

const router = express.Router();

const createBulkValidation = [
  body('productId').notEmpty().withMessage('productId is required'),
  body('quantity')
    .isInt({ min: 1 })
    .withMessage('Quantity must be at least 1'),
  body('proposedPricePerUnit')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('Proposed price must be greater than 0'),
  body('requiredDeliveryDate')
    .notEmpty()
    .withMessage('Required delivery date is required')
    .isISO8601()
    .withMessage('Invalid delivery date format'),
  body('recurring')
    .optional()
    .isIn(RECURRING_FREQUENCIES)
    .withMessage('Recurring must be none, weekly, or monthly'),
];

const respondValidation = [
  body('action')
    .isIn(['accept', 'counter', 'reject'])
    .withMessage('Action must be accept, counter, or reject'),
  body('counterPricePerUnit')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('Counter price must be greater than 0'),
];

router.get('/my', protect, restrictTo('restaurant'), getMyBulkRequests);
router.get('/farmer', protect, restrictTo('farmer'), getFarmerBulkRequests);

router.post(
  '/',
  protect,
  restrictTo('restaurant'),
  createBulkValidation,
  validateRequest,
  createBulkRequest
);

router.patch(
  '/:id/respond',
  protect,
  restrictTo('farmer'),
  respondValidation,
  validateRequest,
  respondToBulkRequest
);

router.patch(
  '/:id/buyer-action',
  protect,
  restrictTo('restaurant'),
  [
    body('action')
      .isIn(['accept_counter', 'cancel'])
      .withMessage('Action must be accept_counter or cancel'),
  ],
  validateRequest,
  buyerBulkAction
);

router.post(
  '/:id/convert',
  protect,
  restrictTo('restaurant'),
  withIdempotency('convert_bulk_order'),
  [
    body('paymentMethod')
      .optional()
      .isIn(['cod', 'razorpay'])
      .withMessage('Payment method must be cod or razorpay'),
  ],
  validateRequest,
  convertBulkRequestToOrder
);

export default router;
