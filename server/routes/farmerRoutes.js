import express from 'express';
import {
  getFarmerDashboardAnalytics,
  getFarmerPublicProfile,
  getFarmers,
} from '../controllers/farmerController.js';
import { protect, restrictTo } from '../middleware/auth.js';

const router = express.Router();

// Dashboard analytics must appear before /:id
router.get(
  '/dashboard/analytics',
  protect,
  restrictTo('farmer'),
  getFarmerDashboardAnalytics
);

router.get('/', getFarmers);
router.get('/:id', getFarmerPublicProfile);

export default router;
