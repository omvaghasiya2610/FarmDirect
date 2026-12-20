import express from 'express';
import { body } from 'express-validator';
import {
  getMyOrders,
  getFarmerOrders,
  getDeliverySlots,
  getOrderById,
  reorderOrder,
  streamOrderUpdates,
  createOrders,
  updateOrderStatus,
  createOrderReview,
} from '../controllers/orderController.js';
import { protect, protectStream, restrictTo } from '../middleware/auth.js';
import { withIdempotency } from '../middleware/idempotency.js';
import { validateRequest } from '../middleware/validate.js';
import { ORDER_STATUSES } from '../models/index.js';

const router = express.Router();

const createOrderValidation = [
  body('items')
    .isArray({ min: 1 })
    .withMessage('Order must contain at least one item'),
  body('items.*.productId')
    .notEmpty()
    .withMessage('Each item must specify a productId'),
  body('items.*.quantity')
    .isInt({ min: 1 })
    .withMessage('Item quantity must be at least 1'),
  body('deliveryAddress.street')
    .trim()
    .notEmpty()
    .withMessage('Delivery street address is required'),
  body('deliveryAddress.city')
    .trim()
    .notEmpty()
    .withMessage('Delivery city is required'),
  body('deliveryAddress.state')
    .trim()
    .notEmpty()
    .withMessage('Delivery state is required'),
  body('deliveryAddress.pincode')
    .trim()
    .notEmpty()
    .withMessage('Delivery postal code is required'),
  body('deliveryAddress.phone')
    .trim()
    .notEmpty()
    .withMessage('Contact phone number is required'),
  body('deliverySlot.date')
    .notEmpty()
    .withMessage('Delivery date is required'),
  body('deliverySlot.timeSlot')
    .notEmpty()
    .withMessage('Delivery time slot is required'),
  body('paymentMethod')
    .optional()
    .isIn(['cod', 'razorpay'])
    .withMessage('Payment method must be cod or razorpay'),
];

const updateStatusValidation = [
  body('status')
    .isIn(ORDER_STATUSES)
    .withMessage(`Status must be one of: ${ORDER_STATUSES.join(', ')}`),
];

const reviewValidation = [
  body('productId').notEmpty().withMessage('productId is required'),
  body('rating')
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be between 1 and 5'),
];

router.get('/delivery-slots', getDeliverySlots);
router.get('/my', protect, restrictTo('customer', 'restaurant'), getMyOrders);
router.get('/farmer', protect, restrictTo('farmer'), getFarmerOrders);
router.post(
  '/',
  protect,
  restrictTo('customer', 'restaurant'),
  withIdempotency('create_order'),
  createOrderValidation,
  validateRequest,
  createOrders
);
router.get('/:id/stream', protectStream, streamOrderUpdates);
router.get('/:id', protect, getOrderById);
router.patch(
  '/:id/status',
  protect,
  updateStatusValidation,
  validateRequest,
  updateOrderStatus
);
router.post(
  '/:id/reorder',
  protect,
  restrictTo('customer', 'restaurant'),
  reorderOrder
);
router.post(
  '/:id/reviews',
  protect,
  restrictTo('customer', 'restaurant'),
  reviewValidation,
  validateRequest,
  createOrderReview
);

export default router;
