import express from 'express';
import { body } from 'express-validator';
import {
  register,
  login,
  logout,
  getMe,
  updateProfile,
  getSavedAddresses,
  addSavedAddress,
  updateSavedAddress,
  deleteSavedAddress,
} from '../controllers/authController.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validate.js';

const router = express.Router();

router.use(authRateLimiter);

const registerValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Full name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .isLength({ min: 8, max: 18 })
    .withMessage('Please enter a valid phone number'),
  body('role')
    .optional()
    .isIn(['customer', 'farmer', 'restaurant', 'admin'])
    .withMessage('Invalid role selected'),
];

const loginValidation = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required'),
];

const updateProfileValidation = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('phone')
    .optional()
    .trim()
    .isLength({ min: 8, max: 18 })
    .withMessage('Please enter a valid phone number'),
];

const savedAddressValidation = [
  body('street').trim().notEmpty().withMessage('Street address is required'),
  body('city').trim().notEmpty().withMessage('City is required'),
  body('state').trim().notEmpty().withMessage('State is required'),
  body('pincode').trim().notEmpty().withMessage('Pincode is required'),
];

const updateSavedAddressValidation = [
  body('street').optional().trim().notEmpty().withMessage('Street address cannot be empty'),
  body('city').optional().trim().notEmpty().withMessage('City cannot be empty'),
  body('state').optional().trim().notEmpty().withMessage('State cannot be empty'),
  body('pincode').optional().trim().notEmpty().withMessage('Pincode cannot be empty'),
];

router.post('/register', registerValidation, validateRequest, register);
router.post('/login', loginValidation, validateRequest, login);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfileValidation, validateRequest, updateProfile);

router.get(
  '/addresses',
  protect,
  restrictTo('customer', 'restaurant'),
  getSavedAddresses
);
router.post(
  '/addresses',
  protect,
  restrictTo('customer', 'restaurant'),
  savedAddressValidation,
  validateRequest,
  addSavedAddress
);
router.put(
  '/addresses/:addressId',
  protect,
  restrictTo('customer', 'restaurant'),
  updateSavedAddressValidation,
  validateRequest,
  updateSavedAddress
);
router.delete(
  '/addresses/:addressId',
  protect,
  restrictTo('customer', 'restaurant'),
  deleteSavedAddress
);

export default router;
