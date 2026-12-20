import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { AppError } from '../utils/responseHandler.js';

let customRazorpayFactory = null;
let cachedRazorpayClient = null;
let cachedKeySignature = '';

/**
 * Allows injecting a mock Razorpay SDK client factory in automated tests.
 */
export function setRazorpayClientFactory(factory) {
  customRazorpayFactory = factory;
  cachedRazorpayClient = null;
  cachedKeySignature = '';
}

export function resetRazorpayClientFactory() {
  customRazorpayFactory = null;
  cachedRazorpayClient = null;
  cachedKeySignature = '';
}

/**
 * Ensures Razorpay Live Mode (rzp_live_*) can never be activated in this project.
 */
export function assertRazorpayTestModeOnly() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  if (keyId.startsWith('rzp_live_')) {
    throw new AppError(
      'Razorpay Live Mode is disabled. Only Razorpay TEST MODE keys (rzp_test_*) are permitted.',
      400
    );
  }
}

/**
 * Evaluates Razorpay TEST Mode credential health without exposing secret values.
 */
export function getRazorpayCredentialsStatus() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  if (keyId.startsWith('rzp_live_')) {
    return {
      configured: false,
      liveModeBlocked: true,
      keyId: '',
      reason:
        'Razorpay Live Mode key (rzp_live_*) is strictly blocked. Configure TEST MODE credentials (rzp_test_*) only.',
    };
  }

  if (
    !keyId ||
    !keyId.startsWith('rzp_test_') ||
    keyId.includes('placeholder') ||
    keyId.includes('your_key') ||
    keyId.length < 14
  ) {
    return {
      configured: false,
      liveModeBlocked: false,
      keyId: '',
      reason:
        'RAZORPAY_KEY_ID is missing or invalid. Provide a valid Razorpay Test Key ID starting with rzp_test_ in server/.env.',
    };
  }

  if (
    !keySecret ||
    keySecret.includes('placeholder') ||
    keySecret.includes('your_razorpay') ||
    keySecret.includes('your_test_secret')
  ) {
    return {
      configured: false,
      liveModeBlocked: false,
      keyId,
      reason:
        'RAZORPAY_KEY_SECRET is missing or still set to a placeholder in server/.env.',
    };
  }

  // Catch masked bullet characters (••••) or non-ASCII characters pasted from a hidden dashboard field
  if (/^[•*\u2022]+$/.test(keySecret) || !/^[\x21-\x7E]{8,}$/.test(keySecret)) {
    return {
      configured: false,
      liveModeBlocked: false,
      keyId,
      reason:
        'RAZORPAY_KEY_SECRET contains masked bullet characters (••••) or invalid characters. Copy the unmasked ASCII Test Key Secret from Razorpay Dashboard into server/.env.',
    };
  }

  return {
    configured: true,
    liveModeBlocked: false,
    keyId,
    reason: '',
  };
}

/**
 * Checks whether valid Razorpay TEST Mode API credentials (`rzp_test_...` + secret) are configured.
 */
export function isRazorpayTestConfigured() {
  return getRazorpayCredentialsStatus().configured;
}

/**
 * Alias preserved for compatibility across controllers.
 */
export function isLiveGatewayConfigured() {
  return isRazorpayTestConfigured();
}

/**
 * Initializes (or refreshes if keys changed) the official Razorpay Node SDK client.
 */
export function initializeRazorpaySDK() {
  assertRazorpayTestModeOnly();
  const status = getRazorpayCredentialsStatus();
  if (!status.configured) {
    cachedRazorpayClient = null;
    cachedKeySignature = '';
    return { initialized: false, reason: status.reason, keyId: status.keyId };
  }

  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const nextSignature = `${status.keyId}:${keySecret.length}:${crypto
    .createHash('sha256')
    .update(keySecret)
    .digest('hex')
    .slice(0, 8)}`;

  if (!cachedRazorpayClient || cachedKeySignature !== nextSignature) {
    cachedRazorpayClient = customRazorpayFactory
      ? customRazorpayFactory({ key_id: status.keyId, key_secret: keySecret })
      : new Razorpay({ key_id: status.keyId, key_secret: keySecret });
    cachedKeySignature = nextSignature;
  }

  return { initialized: true, keyId: status.keyId, client: cachedRazorpayClient };
}

function getSigningSecret() {
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return keySecret;
}

export function getPublicPaymentConfig() {
  const status = getRazorpayCredentialsStatus();
  const demoSandboxAvailable = process.env.NODE_ENV !== 'production';
  return {
    keyId: status.configured ? status.keyId : null,
    razorpayConfigured: status.configured,
    sdkInitialized: Boolean(cachedRazorpayClient) || status.configured,
    gatewayError: status.configured ? '' : status.reason,
    isDemoMode: false,
    demoSandboxAvailable,
    isTestMode: true,
    liveModeBlocked: status.liveModeBlocked,
    currency: 'INR',
    commissionPercent: Number(process.env.PLATFORM_COMMISSION_PERCENT || 5),
  };
}

function mapRazorpaySdkError(err) {
  const statusCode = Number(err?.statusCode || 0);
  const rawDesc =
    err?.error?.description ||
    err?.error?.reason ||
    err?.message ||
    'Unable to communicate with Razorpay Test Gateway.';

  if (statusCode === 401 || /authentication failed/i.test(rawDesc)) {
    return new AppError(
      'Razorpay Test Gateway rejected the configured credentials (401 Authentication failed). Please verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server/.env.',
      502
    );
  }

  if (statusCode >= 400 && statusCode < 500) {
    return new AppError(`Razorpay Test Gateway request error: ${rawDesc}`, 400);
  }

  return new AppError(
    `Razorpay Test Gateway is currently unavailable (${rawDesc}). Please try again or use Cash on Delivery.`,
    503
  );
}

/**
 * Creates a Razorpay TEST Mode order via the official Razorpay SDK.
 * Only creates a local demo_sandbox order when `useDemoSandbox: true` is explicitly passed in non-production dev mode.
 * Never silently falls back to demo_sandbox when Razorpay keys are invalid or the API call fails.
 */
export async function createGatewayOrder({
  amountPaise,
  receipt,
  notes = {},
  useDemoSandbox = false,
}) {
  assertRazorpayTestModeOnly();

  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new AppError(
      'Invalid order amount. Payment amount must be at least ₹1.00 (100 paise).',
      400
    );
  }

  if (useDemoSandbox) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        'Development demo simulator (demo_sandbox) is disabled in production.',
        403
      );
    }
    const demoOrderId = `order_demo_${crypto.randomBytes(6).toString('hex')}`;
    return {
      id: demoOrderId,
      amount: amountPaise,
      currency: 'INR',
      isDemoMode: true,
    };
  }

  const init = initializeRazorpaySDK();
  if (!init.initialized || !init.client) {
    throw new AppError(
      init.reason ||
        'Razorpay Test Gateway is not configured. Add valid RAZORPAY_KEY_ID (rzp_test_*) and RAZORPAY_KEY_SECRET in server/.env.',
      503
    );
  }

  try {
    const order = await init.client.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes,
    });
    return {
      id: order.id,
      amount: order.amount,
      currency: order.currency || 'INR',
      isDemoMode: false,
    };
  } catch (err) {
    throw mapRazorpaySdkError(err);
  }
}

/**
 * Computes Razorpay HMAC-SHA256 payment signature.
 */
export function computeRazorpaySignature(
  razorpayOrderId,
  razorpayPaymentId,
  explicitSecret = null
) {
  const secret =
    explicitSecret ||
    getSigningSecret() ||
    (process.env.NODE_ENV !== 'production' ? 'farmdirect_dev_demo_hmac_secret' : '');
  if (!secret) {
    throw new AppError('Payment signing secret is not configured on the server.', 503);
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

/**
 * Constant-time verification of Razorpay payment signature.
 */
export function verifyRazorpaySignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  isDemoOrder = false,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }

  if (!isDemoOrder && !isRazorpayTestConfigured()) {
    return false;
  }

  const expected = computeRazorpaySignature(
    razorpayOrderId,
    razorpayPaymentId,
    isDemoOrder ? 'farmdirect_dev_demo_hmac_secret' : null
  );
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(razorpaySignature), 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function computeRazorpayWebhookSignature(
  rawBody,
  explicitSecret = null
) {
  const secret = (explicitSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return '';
  }
  return crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
}

/**
 * Constant-time HMAC-SHA256 verification of incoming Razorpay webhook payloads.
 */
export function verifyRazorpayWebhookSignature(rawBody, signatureHeader) {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret || !rawBody || !signatureHeader) {
    return false;
  }
  const expected = computeRazorpayWebhookSignature(rawBody, webhookSecret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signatureHeader).trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Refunds a captured Razorpay test payment via the official SDK (or simulates refund for explicit demo_sandbox orders).
 */
export async function refundGatewayPayment(razorpayPaymentId, amountPaise) {
  assertRazorpayTestModeOnly();

  if (razorpayPaymentId && razorpayPaymentId.startsWith('pay_demo_')) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError('Demo refunds are disabled in production.', 403);
    }
    return {
      id: `rfnd_demo_${crypto.randomBytes(5).toString('hex')}`,
      payment_id: razorpayPaymentId,
      amount: amountPaise,
      status: 'processed',
    };
  }

  const init = initializeRazorpaySDK();
  if (!init.initialized || !init.client) {
    throw new AppError(
      init.reason || 'Razorpay Test Gateway is unavailable to process refund.',
      503
    );
  }

  try {
    return await init.client.payments.refund(razorpayPaymentId, {
      amount: amountPaise,
    });
  } catch (err) {
    throw mapRazorpaySdkError(err);
  }
}
