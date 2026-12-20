import { validationResult } from 'express-validator';
import { AppError } from '../utils/responseHandler.js';

/**
 * Extracts express-validator errors and forwards a 400 AppError if any exist.
 */
export const validateRequest = (req, res, next) => {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const formatted = result.array().map((err) => ({
      field: err.path,
      message: err.msg,
    }));
    return next(new AppError(formatted[0].message || 'Validation failed', 400, formatted));
  }
  next();
};
