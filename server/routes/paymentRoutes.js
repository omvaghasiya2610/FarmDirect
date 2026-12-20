import express from 'express';
import { body } from 'express-validator';
import {
  completeDemoPayment,
  createPaymentOrder,
  getPaymentConfig,
  handleRazorpayWebhook,
  markPaymentFailed,
  refundOrderPayment,
  verifyPayment,
} from '../controllers/paymentController.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { withIdempotency } from '../middleware/idempotency.js';
import { paymentRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validate.js';

const router = express.Router();

// Asynchronous server-to-server webhook verified via HMAC-SHA256 on raw body (exempt from user rate limiter)
router.post('/webhook', handleRazorpayWebhook);

router.use(paymentRateLimiter);

router.get('/config', protect, getPaymentConfig);

router.post(
  '/create-order',
  protect,
  restrictTo('customer', 'restaurant'),
  withIdempotency('create_payment_order'),
  [
    body('orderIds')
      .isArray({ min: 1 })
      .withMessage('orderIds must be a non-empty array'),
    body('useDemoSandbox')
      .optional()
      .isBoolean()
      .withMessage('useDemoSandbox must be a boolean'),
  ],
  validateRequest,
  createPaymentOrder
);

router.post(
  '/verify',
  protect,
  restrictTo('customer', 'restaurant'),
  [
    body('razorpay_order_id').notEmpty().withMessage('razorpay_order_id is required'),
    body('razorpay_payment_id').notEmpty().withMessage('razorpay_payment_id is required'),
    body('razorpay_signature').notEmpty().withMessage('razorpay_signature is required'),
    body('orderIds').isArray({ min: 1 }).withMessage('orderIds are required'),
  ],
  validateRequest,
  verifyPayment
);

router.post(
  '/demo-checkout',
  protect,
  restrictTo('customer', 'restaurant'),
  [
    body('razorpay_order_id').notEmpty().withMessage('razorpay_order_id is required'),
    body('orderIds').isArray({ min: 1 }).withMessage('orderIds are required'),
  ],
  validateRequest,
  completeDemoPayment
);

router.post(
  '/mark-failed',
  protect,
  restrictTo('customer', 'restaurant'),
  [
    body('orderIds')
      .isArray({ min: 1 })
      .withMessage('orderIds must be a non-empty array'),
    body('status')
      .optional()
      .isIn(['failed', 'cancelled'])
      .withMessage('status must be failed or cancelled'),
  ],
  validateRequest,
  markPaymentFailed
);

router.post(
  '/refund',
  protect,
  restrictTo('farmer', 'admin'),
  [body('orderId').notEmpty().withMessage('orderId is required')],
  validateRequest,
  refundOrderPayment
);

export default router;
