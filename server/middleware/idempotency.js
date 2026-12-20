import crypto from 'node:crypto';
import { IdempotencyKey } from '../models/index.js';
import { AppError } from '../utils/responseHandler.js';

const TTL_MS = 24 * 60 * 60 * 1000;

function computePayloadHash(body) {
  const normalized = JSON.stringify(body ?? {});
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Middleware enforcing Idempotency-Key semantics for POST order/payment creation endpoints.
 * When `Idempotency-Key` header is omitted, requests proceed normally for backward compatibility.
 */
export function withIdempotency(scope) {
  return async (req, res, next) => {
    const rawKey = req.get('Idempotency-Key');
    if (!rawKey) return next();

    const key = String(rawKey).trim();
    if (!key || key.length > 128) {
      return next(
        new AppError('Idempotency-Key header must be 1 to 128 characters.', 400)
      );
    }

    if (!req.user?._id) {
      return next(new AppError('Authentication required for idempotent requests.', 401));
    }

    const requestHash = computePayloadHash(req.body);
    const lookup = { userId: req.user._id, scope, key };

    try {
      const existing = await IdempotencyKey.findOne(lookup).lean();
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return next(
            new AppError(
              'Idempotency-Key has already been used with different request parameters.',
              409
            )
          );
        }
        if (existing.status === 'processing') {
          return next(
            new AppError(
              'A request with this Idempotency-Key is currently processing. Please wait.',
              409
            )
          );
        }
        res.setHeader('Idempotency-Replayed', 'true');
        return res.status(existing.statusCode || 200).json(existing.responseBody);
      }

      const record = await IdempotencyKey.create({
        ...lookup,
        requestHash,
        status: 'processing',
        expiresAt: new Date(Date.now() + TTL_MS),
      });

      let savedOutcome = false;
      const originalJson = res.json.bind(res);

      res.json = async (body) => {
        const statusCode = res.statusCode || 200;
        if (statusCode >= 200 && statusCode < 300) {
          savedOutcome = true;
          try {
            await IdempotencyKey.findByIdAndUpdate(record._id, {
              $set: {
                status: 'completed',
                statusCode,
                responseBody: body,
              },
            });
          } catch {
            // Non-blocking fallback
          }
        } else {
          IdempotencyKey.findByIdAndDelete(record._id).catch(() => {});
        }
        return originalJson(body);
      };

      res.on('close', () => {
        if (!savedOutcome) {
          IdempotencyKey.deleteOne({
            _id: record._id,
            status: 'processing',
          }).catch(() => {});
        }
      });

      return next();
    } catch (err) {
      if (err?.code === 11000) {
        const replay = await IdempotencyKey.findOne(lookup).lean();
        if (replay && replay.status === 'completed') {
          if (replay.requestHash !== requestHash) {
            return next(
              new AppError(
                'Idempotency-Key has already been used with different request parameters.',
                409
              )
            );
          }
          res.setHeader('Idempotency-Replayed', 'true');
          return res.status(replay.statusCode || 200).json(replay.responseBody);
        }
        return next(
          new AppError(
            'A request with this Idempotency-Key is currently processing. Please wait.',
            409
          )
        );
      }
      return next(err);
    }
  };
}
