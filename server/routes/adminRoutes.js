import express from 'express';
import { body } from 'express-validator';
import {
  getAdminFarmers,
  getAdminNotifications,
  getAdminOrders,
  getAdminOverview,
  getAdminUsers,
  toggleUserActive,
  updateFarmerApproval,
} from '../controllers/adminController.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';

const router = express.Router();

// All admin endpoints require authenticated Admin role
router.use(protect, restrictTo('admin'));

router.get('/overview', getAdminOverview);
router.get('/farmers', getAdminFarmers);
router.patch(
  '/farmers/:id/approval',
  [
    body('action')
      .isIn(['approve', 'reject'])
      .withMessage('Action must be approve or reject'),
    body('rejectionReason')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Rejection reason cannot exceed 500 characters'),
  ],
  validateRequest,
  updateFarmerApproval
);
router.get('/orders', getAdminOrders);
router.get('/notifications', getAdminNotifications);
router.get('/users', getAdminUsers);
router.patch('/users/:id/toggle-active', toggleUserActive);

export default router;
