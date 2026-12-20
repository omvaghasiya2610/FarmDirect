import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import { validateIntegrationConfig } from '../config/validateEnv.js';
import { FarmerProfile, Notification, Order, Product, User } from '../models/index.js';
import {
  notifyOrderPlaced,
  notifyOrderStatusChanged,
  notifyPaymentVerified,
} from '../services/notificationService.js';
import {
  computeRazorpaySignature,
  isRazorpayTestConfigured,
  resetRazorpayClientFactory,
  setRazorpayClientFactory,
} from '../services/paymentService.js';
import {
  formatWhatsAppAddress,
  resetTwilioClientFactory,
  resetWhatsAppProvider,
  setTwilioClientFactory,
  setWhatsAppProvider,
} from '../services/whatsappProvider.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_sandbox_integration_suite';
process.env.NODE_ENV = 'test';
process.env.PLATFORM_COMMISSION_PERCENT = '5';
process.env.WHATSAPP_RETRY_DELAY_MS = '5';

let mongoServer;
let server;
let baseUrl;

const savedEnv = {
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
  ENABLE_WHATSAPP_NOTIFICATIONS: process.env.ENABLE_WHATSAPP_NOTIFICATIONS,
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_WHATSAPP_FROM: process.env.TWILIO_WHATSAPP_FROM,
  TWILIO_SANDBOX_JOINED_NUMBERS: process.env.TWILIO_SANDBOX_JOINED_NUMBERS,
};

function restoreEnv() {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

const request = async (path, { method = 'GET', body = null, token = null } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
};

const nextDayISO = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
};

async function setupFarmerAndCustomer() {
  const farmer = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Kisan Grower',
      email: 'kisan@farm.in',
      password: 'password123',
      phone: '+919811112222',
      role: 'farmer',
      farmName: 'Kisan Organic Farm',
      location: { district: 'Nashik', state: 'Maharashtra' },
    },
  });
  const customer = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Asha Buyer',
      email: 'asha@buyer.in',
      password: 'password123',
      phone: '+919822223333',
      role: 'customer',
    },
  });
  const otherCustomer = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Other Buyer',
      email: 'other@buyer.in',
      password: 'password123',
      phone: '+919833334444',
      role: 'customer',
    },
  });

  const prod = await request('/api/products', {
    method: 'POST',
    token: farmer.data.data.token,
    body: {
      name: 'Organic Basmati Rice',
      category: 'grains',
      pricePerUnit: 100,
      unit: 'kg',
      availableStock: 200,
      harvestDate: new Date().toISOString(),
    },
  });

  return {
    farmerUser: farmer.data.data.user,
    farmerToken: farmer.data.data.token,
    customerUser: customer.data.data.user,
    customerToken: customer.data.data.token,
    otherToken: otherCustomer.data.data.token,
    product: prod.data.data.product,
  };
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  resetRazorpayClientFactory();
  resetTwilioClientFactory();
  resetWhatsAppProvider();
  restoreEnv();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  resetRazorpayClientFactory();
  resetTwilioClientFactory();
  resetWhatsAppProvider();
  restoreEnv();
  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe('Razorpay Test Mode Integration Scenarios', () => {
  it('handles missing credentials, blocks Live Mode keys, validates config, and tests mocked Test Mode checkout end-to-end', async () => {
    // 1. Live mode key must be flagged by config validator and rejected on payment endpoints
    process.env.RAZORPAY_KEY_ID = 'rzp_live_blocked_example';
    process.env.RAZORPAY_KEY_SECRET = 'some_secret';
    const liveCheck = validateIntegrationConfig({ log: false });
    assert.equal(liveCheck.valid, false);
    assert.equal(isRazorpayTestConfigured(), false);

    const { customerToken, otherToken, product } = await setupFarmerAndCustomer();
    const orderRes = await request('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        items: [{ productId: product._id, quantity: 10 }], // ₹1,000 -> free delivery
        deliveryAddress: {
          street: '15 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919822223333',
        },
        deliverySlot: { date: nextDayISO(), timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'razorpay',
      },
    });
    assert.equal(orderRes.status, 201);
    const order = orderRes.data.data.orders[0];

    // Live Mode must be rejected even if accidentally configured
    const blockedCreate = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(blockedCreate.status, 400);

    // 2. Missing or masked bullet credentials NEVER silently fall back to demo_sandbox
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    assert.equal(isRazorpayTestConfigured(), false);
    const missingCredOrderRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(missingCredOrderRes.status, 503);

    process.env.RAZORPAY_KEY_ID = 'rzp_test_mock_sandbox_key';
    process.env.RAZORPAY_KEY_SECRET = '••••••••••••••••';
    assert.equal(isRazorpayTestConfigured(), false);
    const maskedBulletRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(maskedBulletRes.status, 503);
    assert.match(maskedBulletRes.data.message, /masked bullet/i);

    // Explicit development demo fallback works ONLY when explicitly requested in non-production
    const simCreate = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id], useDemoSandbox: true },
    });
    assert.equal(simCreate.status, 200);
    assert.equal(simCreate.data.data.isDemoMode, true);
    assert.equal(simCreate.data.data.amountPaise, 100000);

    // 3. Configure rzp_test_ keys + mock Razorpay SDK -> unauthorized customer blocked, API failure surfaces cleanly, & tampered amount rejected
    process.env.RAZORPAY_KEY_ID = 'rzp_test_college_demo_123';
    process.env.RAZORPAY_KEY_SECRET = 'test_secret_abc_999';

    // Simulate Razorpay 401 Authentication failed -> must return 502 error, NEVER silent demo_sandbox fallback
    setRazorpayClientFactory(() => ({
      orders: {
        async create() {
          const err = new Error();
          err.statusCode = 401;
          err.error = { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' };
          throw err;
        },
      },
    }));
    const sdkAuthFail = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(sdkAuthFail.status, 502);
    assert.match(sdkAuthFail.data.message, /Authentication failed/i);

    let sdkCalls = 0;
    setRazorpayClientFactory(() => ({
      orders: {
        async create(opts) {
          sdkCalls += 1;
          return {
            id: `order_rzptest_${opts.amount}`,
            amount: opts.amount,
            currency: opts.currency,
          };
        },
      },
    }));

    const unauthCreate = await request('/api/payments/create-order', {
      method: 'POST',
      token: otherToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(unauthCreate.status, 404);

    // Unauthorized amount modification attempt
    const tamperedAmtRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id], amountPaise: 100 },
    });
    assert.equal(tamperedAmtRes.status, 400);
    assert.equal(sdkCalls, 0);

    // Invalid DB order amount (< 100 paise) rejected cleanly
    const zeroOrder = await Order.create({
      orderNumber: 'FD-ZERO-001',
      customerId: order.customerId._id,
      farmerId: order.farmerId._id,
      items: order.items,
      deliveryAddress: order.deliveryAddress,
      deliverySlot: order.deliverySlot,
      totals: {
        itemsTotal: 0,
        discountTotal: 0,
        deliveryFee: 0,
        platformCommissionPercent: 5,
        platformCommissionAmount: 0,
        farmerPayoutAmount: 0,
        grandTotal: 0,
      },
      payment: { method: 'razorpay', status: 'pending' },
    });
    const zeroAmtRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [zeroOrder._id] },
    });
    assert.equal(zeroAmtRes.status, 400);

    // Valid Test Mode Razorpay order creation (₹1,000 = 100,000 paise)
    const rzpCreate = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order._id] },
    });
    assert.equal(rzpCreate.status, 200);
    assert.equal(sdkCalls, 1);
    assert.equal(rzpCreate.data.data.isDemoMode, false);
    assert.equal(rzpCreate.data.data.isTestMode, true);
    assert.equal(rzpCreate.data.data.razorpayOrderId, 'order_rzptest_100000');

    // Cancelled checkout updates payment status to 'cancelled' cleanly
    const cancelCheckout = await request('/api/payments/mark-failed', {
      method: 'POST',
      token: customerToken,
      body: {
        orderIds: [order._id],
        status: 'cancelled',
        reason: 'Customer closed Razorpay modal',
      },
    });
    assert.equal(cancelCheckout.status, 200);
    assert.equal((await Order.findById(order._id)).payment.status, 'cancelled');

    // Failed payment updates status to 'failed' & triggers payment_failed WhatsApp notification
    const failCheckout = await request('/api/payments/mark-failed', {
      method: 'POST',
      token: customerToken,
      body: {
        orderIds: [order._id],
        status: 'failed',
        reason: 'Card authentication failed in Test Mode',
      },
    });
    assert.equal(failCheckout.status, 200);
    assert.equal((await Order.findById(order._id)).payment.status, 'failed');
    const paymentFailedNotif = await Notification.findOne({
      orderId: order._id,
      notificationType: 'payment_failed',
    }).lean();
    assert.ok(paymentFailedNotif);

    // Invalid payment signature rejected (400)
    const badVerify = await request('/api/payments/verify', {
      method: 'POST',
      token: customerToken,
      body: {
        razorpay_order_id: 'order_rzptest_100000',
        razorpay_payment_id: 'pay_rzptest_001',
        razorpay_signature: 'bad_signature_hex',
        orderIds: [order._id],
      },
    });
    assert.equal(badVerify.status, 400);

    // Valid signature passes, calculates ₹50 commission & ₹950 farmer payable
    const validSig = computeRazorpaySignature(
      'order_rzptest_100000',
      'pay_rzptest_001'
    );
    const okVerify = await request('/api/payments/verify', {
      method: 'POST',
      token: customerToken,
      body: {
        razorpay_order_id: 'order_rzptest_100000',
        razorpay_payment_id: 'pay_rzptest_001',
        razorpay_signature: validSig,
        orderIds: [order._id],
      },
    });
    assert.equal(okVerify.status, 200);
    assert.equal(okVerify.data.data.verified, true);
    assert.equal(okVerify.data.data.gatewayMode, 'razorpay_test');

    const dbPaidOrder = await Order.findById(order._id);
    assert.equal(dbPaidOrder.payment.status, 'paid');
    assert.equal(dbPaidOrder.payment.verificationStatus, 'verified');
    assert.equal(dbPaidOrder.payment.amount, 1000);
    assert.equal(dbPaidOrder.payment.amountPaise, 100000);
    assert.equal(dbPaidOrder.totals.platformCommissionPercent, 5);
    assert.equal(dbPaidOrder.totals.platformCommissionAmount, 50);
    assert.equal(dbPaidOrder.totals.farmerPayoutAmount, 950);

    // Duplicate payment verification MUST be rejected (409)
    const dupVerify = await request('/api/payments/verify', {
      method: 'POST',
      token: customerToken,
      body: {
        razorpay_order_id: 'order_rzptest_100000',
        razorpay_payment_id: 'pay_rzptest_001',
        razorpay_signature: validSig,
        orderIds: [order._id],
      },
    });
    assert.equal(dupVerify.status, 409);
  });
});

describe('Twilio WhatsApp Sandbox Integration Scenarios', () => {
  it('handles disabled notifications, missing credentials, invalid phones, unjoined sandbox, API failures, dedupe, and real SDK mock success', async () => {
    const { farmerUser, farmerToken, customerUser, customerToken, product } =
      await setupFarmerAndCustomer();

    // 1. WhatsApp disabled via ENABLE_WHATSAPP_NOTIFICATIONS=false -> logs disabled without breaking order
    process.env.ENABLE_WHATSAPP_NOTIFICATIONS = 'false';
    const disabledOrderRes = await request('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        items: [{ productId: product._id, quantity: 10 }],
        deliveryAddress: {
          street: '20 Park Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919822223333',
        },
        deliverySlot: { date: nextDayISO(), timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'razorpay',
      },
    });
    assert.equal(disabledOrderRes.status, 201);
    const order1Id = disabledOrderRes.data.data.orders[0]._id;
    const disabledLogs = await Notification.find({ orderId: order1Id }).lean();
    assert.equal(disabledLogs.length, 2);
    assert.ok(disabledLogs.every((l) => l.status === 'disabled'));

    // Clear logs and enable WhatsApp for credential / provider tests
    await Notification.deleteMany({});
    process.env.ENABLE_WHATSAPP_NOTIFICATIONS = 'true';

    // 2. Missing Twilio credentials when enabled -> logs 'failed' without breaking payment verification
    process.env.TWILIO_ACCOUNT_SID = 'AC_placeholder';
    process.env.TWILIO_AUTH_TOKEN = 'placeholder_token';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_placeholder';
    process.env.RAZORPAY_KEY_SECRET = 'sandbox_hmac_secret';

    const createPayRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: customerToken,
      body: { orderIds: [order1Id], useDemoSandbox: true },
    });
    const rzpId = createPayRes.data.data.razorpayOrderId;
    const demoPay = await request('/api/payments/demo-checkout', {
      method: 'POST',
      token: customerToken,
      body: { razorpay_order_id: rzpId, orderIds: [order1Id], outcome: 'success' },
    });
    assert.equal(demoPay.status, 200);
    assert.equal((await Order.findById(order1Id)).payment.status, 'paid');
    const missingCredLog = await Notification.findOne({
      orderId: order1Id,
      eventType: 'payment_verified',
    }).lean();
    assert.ok(missingCredLog);
    assert.equal(missingCredLog.status, 'failed');
    assert.match(missingCredLog.errorMessage, /Missing or invalid Twilio/);

    // 3. Configure valid Twilio credentials + mock Twilio SDK
    process.env.TWILIO_ACCOUNT_SID = 'AC1234567890abcdef1234567890abcd';
    process.env.TWILIO_AUTH_TOKEN = 'real_test_auth_token_never_logged';
    process.env.TWILIO_WHATSAPP_FROM = 'whatsapp:+14155238886';

    // Phone format helper validation
    assert.equal(formatWhatsAppAddress('9876543210'), 'whatsapp:+919876543210');
    assert.equal(formatWhatsAppAddress('+91 98765-43210'), 'whatsapp:+919876543210');
    assert.equal(formatWhatsAppAddress('123'), '');
    assert.equal(formatWhatsAppAddress('invalid-phone'), '');

    // Invalid phone rejected cleanly without retries
    const invalidPhoneOrder = {
      ...(await Order.findById(order1Id).lean()),
      deliveryAddress: { phone: '123' },
    };
    await Notification.deleteMany({});
    await notifyOrderPlaced({
      order: invalidPhoneOrder,
      customer: { ...customerUser, phone: '123' },
      farmer: farmerUser,
    });
    const invalidPhoneLog = await Notification.findOne({
      recipientId: customerUser._id,
    }).lean();
    assert.equal(invalidPhoneLog.status, 'failed');
    assert.match(invalidPhoneLog.errorMessage, /Invalid recipient phone/);

    // 4. Sandbox recipient not joined (via TWILIO_SANDBOX_JOINED_NUMBERS + Twilio 63015 error)
    process.env.TWILIO_SANDBOX_JOINED_NUMBERS = '+919999999999';
    await Notification.deleteMany({});
    await notifyOrderPlaced({
      order: await Order.findById(order1Id).lean(),
      customer: customerUser,
      farmer: farmerUser,
    });
    const allowlistFail = await Notification.findOne({
      recipientId: customerUser._id,
    }).lean();
    assert.equal(allowlistFail.status, 'failed');
    assert.match(allowlistFail.errorMessage, /not joined/i);

    delete process.env.TWILIO_SANDBOX_JOINED_NUMBERS;
    setTwilioClientFactory(() => ({
      messages: {
        async create() {
          const err = new Error('Channel did not find To address (63015)');
          err.code = 63015;
          throw err;
        },
      },
    }));
    await Notification.deleteMany({});
    await notifyOrderPlaced({
      order: await Order.findById(order1Id).lean(),
      customer: customerUser,
      farmer: farmerUser,
    });
    const code63015Log = await Notification.findOne({
      recipientId: customerUser._id,
    }).lean();
    assert.equal(code63015Log.status, 'failed');
    assert.match(code63015Log.errorMessage, /63015|not joined/i);

    // 5. Twilio API transient/permanent error never leaks auth token & preserves verified payment
    setTwilioClientFactory(() => ({
      messages: {
        async create() {
          throw new Error(
            'Twilio network timeout using token real_test_auth_token_never_logged'
          );
        },
      },
    }));
    await Notification.deleteMany({});
    await notifyPaymentVerified({
      order: await Order.findById(order1Id).lean(),
      customer: customerUser,
      farmer: farmerUser,
    });
    const sanitizedErrLog = await Notification.findOne({
      recipientId: customerUser._id,
      eventType: 'payment_verified',
    }).lean();
    assert.equal(sanitizedErrLog.status, 'failed');
    assert.ok(!sanitizedErrLog.errorMessage.includes('real_test_auth_token_never_logged'));
    assert.match(sanitizedErrLog.errorMessage, /\[REDACTED\]/);
    assert.equal((await Order.findById(order1Id)).payment.status, 'paid');

    // 6. Successful Sandbox message delivery + duplicate notification prevention + status milestones
    const sentPayloads = [];
    setTwilioClientFactory(() => ({
      messages: {
        async create(payload) {
          sentPayloads.push(payload);
          return { sid: `SM_live_${sentPayloads.length}`, status: 'queued' };
        },
      },
    }));

    await Notification.deleteMany({});
    const paidOrderDoc = await Order.findById(order1Id).lean();
    await notifyOrderPlaced({
      order: paidOrderDoc,
      customer: customerUser,
      farmer: farmerUser,
      farmName: 'Kisan Organic Farm',
    });
    // Duplicate order_placed call must be ignored (no duplicate Twilio calls)
    await notifyOrderPlaced({
      order: paidOrderDoc,
      customer: customerUser,
      farmer: farmerUser,
      farmName: 'Kisan Organic Farm',
    });
    assert.equal(sentPayloads.length, 2); // Only 1 customer + 1 farmer

    await notifyPaymentVerified({
      order: paidOrderDoc,
      customer: customerUser,
      farmer: farmerUser,
    });
    // Duplicate payment_verified call skipped
    await notifyPaymentVerified({
      order: paidOrderDoc,
      customer: customerUser,
      farmer: farmerUser,
    });
    assert.equal(sentPayloads.length, 4);

    // Verify full Twilio fields in MongoDB
    const custPaymentLog = await Notification.findOne({
      orderId: order1Id,
      recipientId: customerUser._id,
      notificationType: 'payment_verified',
    }).lean();
    assert.equal(custPaymentLog.status, 'sent');
    assert.equal(custPaymentLog.isSimulated, false);
    assert.equal(custPaymentLog.deliveryStatus, 'queued');
    assert.ok(custPaymentLog.providerMessageId.startsWith('SM_live_'));
    assert.ok(custPaymentLog.sentAt);

    // Status flow triggers Confirmed -> Packed -> Dispatched (Out for Delivery) -> Delivered notifications
    for (const status of ['Confirmed', 'Packed', 'Out for Delivery', 'Delivered']) {
      const patchRes = await request(`/api/orders/${order1Id}/status`, {
        method: 'PATCH',
        token: farmerToken,
        body: { status },
      });
      assert.equal(patchRes.status, 200);
    }

    const milestoneTypes = (
      await Notification.find({
        orderId: order1Id,
        recipientId: customerUser._id,
        status: 'sent',
      }).lean()
    ).map((n) => n.notificationType);

    for (const expectedType of [
      'order_placed',
      'payment_verified',
      'order_confirmed',
      'order_packed',
      'order_dispatched',
      'order_delivered',
    ]) {
      assert.ok(
        milestoneTypes.includes(expectedType),
        `Expected ${expectedType} notification to be logged`
      );
    }

    // Duplicate status notification call must not create extra Twilio send
    const countBefore = sentPayloads.length;
    await notifyOrderStatusChanged({
      order: await Order.findById(order1Id).lean(),
      customer: customerUser,
      farmer: farmerUser,
      nextStatus: 'Delivered',
    });
    assert.equal(sentPayloads.length, countBefore);

    // 7. Admin audit logs & unauthorized access guards
    const adminUser = await User.create({
      name: 'Owner Admin',
      email: 'owner@farmdirect.in',
      password: 'password123',
      phone: '+919800009999',
      role: 'admin',
    });
    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: adminUser.email, password: 'password123' },
    });
    const adminToken = adminLogin.data.data.token;

    const overviewRes = await request('/api/admin/overview', { token: adminToken });
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.data.data.integrations.razorpayLiveMoney, false);
    assert.equal(overviewRes.data.data.financials.simulatedPaymentsTotal, 1000);
    assert.equal(overviewRes.data.data.financials.simulatedPaymentsCount, 1);

    const adminNotifRes = await request('/api/admin/notifications', {
      token: adminToken,
    });
    assert.equal(adminNotifRes.status, 200);
    assert.ok(adminNotifRes.data.data.notifications.length >= 6);

    const forbiddenAdminNotifs = await request('/api/admin/notifications', {
      token: customerToken,
    });
    assert.equal(forbiddenAdminNotifs.status, 403);
  });
});
