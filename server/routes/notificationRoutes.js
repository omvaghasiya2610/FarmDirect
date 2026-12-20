import express from 'express';
import {
  getMyNotifications,
  retryNotification,
} from '../controllers/notificationController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/my', protect, getMyNotifications);
router.post('/:id/retry', protect, retryNotification);

export default router;
