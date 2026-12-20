import express from 'express';
import mongoose from 'mongoose';
import authRoutes from './authRoutes.js';
import productRoutes from './productRoutes.js';
import farmerRoutes from './farmerRoutes.js';
import orderRoutes from './orderRoutes.js';
import paymentRoutes from './paymentRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import bulkRoutes from './bulkRoutes.js';
import adminRoutes from './adminRoutes.js';
import { sendSuccess } from '../utils/responseHandler.js';

const router = express.Router();

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

router.get('/health', (req, res) => {
  return sendSuccess(
    res,
    {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'FarmDirect API',
      environment: process.env.NODE_ENV || 'development',
      database: DB_STATES[mongoose.connection.readyState] || 'unknown',
    },
    'API is healthy'
  );
});

router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/farmers', farmerRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/bulk-requests', bulkRoutes);
router.use('/admin', adminRoutes);

export default router;
