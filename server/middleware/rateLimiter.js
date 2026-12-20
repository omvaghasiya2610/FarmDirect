import { rateLimit } from 'express-rate-limit';

const shouldSkipRateLimit = () =>
  process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true';

const buildHandler = (message) => (req, res) => {
  return res.status(429).json({
    success: false,
    message,
  });
};

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.AUTH_RATE_LIMIT_MAX || 60),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  handler: buildHandler(
    'Too many authentication requests from this client. Please try again shortly.'
  ),
});

export const paymentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.PAYMENT_RATE_LIMIT_MAX || 50),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => shouldSkipRateLimit() || req.path === '/webhook',
  handler: buildHandler(
    'Too many payment requests. Please wait a moment before retrying.'
  ),
});
