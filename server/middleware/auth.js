import jwt from 'jsonwebtoken';
import { User, FarmerProfile } from '../models/index.js';
import { AppError, asyncHandler } from '../utils/responseHandler.js';

async function authenticateToken(req, token) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('Server JWT configuration missing', 500);
  }

  const decoded = jwt.verify(token, secret);
  const user = await User.findById(decoded.id);
  if (!user) {
    throw new AppError('The user belonging to this token no longer exists.', 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact support.', 403);
  }

  req.user = user;

  const lastActiveMs = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
  if (!user.isSignedIn || Date.now() - lastActiveMs > 60_000) {
    User.findByIdAndUpdate(user._id, {
      $set: { lastActiveAt: new Date(), isSignedIn: true },
    }).catch(() => {});
  }

  if (user.role === 'farmer') {
    req.farmerProfile = await FarmerProfile.findOne({ userId: user._id });
  }
}

/**
 * Verifies the Bearer JWT token from the Authorization header
 * and attaches the authenticated user (and farmerProfile if role is 'farmer') to req.
 */
export const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(
      new AppError('Authentication required. Please log in to continue.', 401)
    );
  }

  await authenticateToken(req, token);
  next();
});

/**
 * EventSource-friendly auth middleware allowing `?token=` when Authorization
 * headers cannot be set by browser EventSource, while redacting tokens from URL logs.
 */
export const protectStream = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    token = req.query.token.trim();
  }

  if (req.originalUrl) {
    req.originalUrl = req.originalUrl.replace(
      /([?&]token=)[^&]+/gi,
      '$1[REDACTED]'
    );
  }

  if (!token) {
    return next(
      new AppError('Authentication required. Please log in to continue.', 401)
    );
  }

  await authenticateToken(req, token);
  next();
});

/**
 * Role-based access guard.
 * Usage: restrictTo('farmer', 'admin')
 */
export const restrictTo = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. This action requires one of the following roles: ${allowedRoles.join(', ')}`,
          403
        )
      );
    }

    next();
  };
};

/**
 * Ensures a farmer has been approved by an Admin before performing protected farm operations.
 */
export const requireApprovedFarmer = (req, res, next) => {
  if (!req.user || req.user.role !== 'farmer') {
    return next(new AppError('Farmer role required', 403));
  }

  if (!req.farmerProfile || !req.farmerProfile.isApproved) {
    return next(
      new AppError(
        'Your farmer profile is awaiting Admin approval before you can publish or receive orders.',
        403
      )
    );
  }

  next();
};
