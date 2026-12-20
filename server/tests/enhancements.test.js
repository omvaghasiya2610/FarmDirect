import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import {
  FarmerProfile,
  IdempotencyKey,
  Notification,
  Order,
  Product,
  User,
} from '../models/index.js';
import {
  computeRazorpayWebhookSignature,
  resetRazorpayClientFactory,
  setRazorpayClientFactory,
} from '../services/paymentService.js';
import {
  resetWhatsAppProvider,
  setWhatsAppProvider,
} from '../services/whatsappProvider.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_enhancements_suite';
process.env.RAZORPAY_KEY_ID = 'rzp_test_enhancements_key';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_enhancements';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_enhancements';
process.env.NODE_ENV = 'test';
process.env.WHATSAPP_RETRY_DELAY_MS = '5';

let mongoServer;
let server;
let baseUrl;

const request = async (
  path,
  { method = 'GET', body = null, token = null, headers: extraHeaders = {} } = {}
) => {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
};

const setupMarketplaceActors = async () => {
  const farmerReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Enhance Farmer',
      email: 'efarmer@farm.com',
      password: 'password123',
      phone: '+919800001001',
      role: 'farmer',
      farmName: 'Kaveri Trace Farm',
      location: { district: 'Mysuru', state: 'Karnataka', pincode: '570001' },
    },
  });
  const buyerReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Enhance Buyer',
      email: 'ebuyer@example.com',
      password: 'password123',
      phone: '+919800001002',
      role: 'customer',
    },
  });
  const otherBuyerReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Other Buyer',
      email: 'otherbuyer@example.com',
      password: 'password123',
      phone: '+919800001003',
      role: 'customer',
    },
  });
  const adminUser = await User.create({
    name: 'Enhance Admin',
    email: 'eadmin@farmdirect.com',
    password: 'password123',
    phone: '+919800001004',
    role: 'admin',
  });
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: adminUser.email, password: 'password123' },
  });

  const farmerToken = farmerReg.data.data.token;
  const buyerToken = buyerReg.data.data.token;
  const otherBuyerToken = otherBuyerReg.data.data.token;
  const adminToken = adminLogin.data.data.token;

  await FarmerProfile.findOneAndUpdate(
    { userId: farmerReg.data.data.user._id },
    { isApproved: true }
  );

  const p1 = await request('/api/products', {
    method: 'POST',
    token: farmerToken,
    body: {
      name: 'Organic Heirloom Tomatoes',
      category: 'vegetables',
      pricePerUnit: 80,
      unit: 'kg',
      availableStock: 25,
      minOrderQty: 1,
      harvestDate: '2026-12-18',
      isOrganic: true,
    },
  });

  const p2 = await request('/api/products', {
    method: 'POST',
    token: farmerToken,
    body: {
      name: 'Farm Sweet Corn',
      category: 'vegetables',
      pricePerUnit: 60,
      unit: 'kg',
      availableStock: 20,
      minOrderQty: 1,
      harvestDate: '2026-12-19',
      isOrganic: false,
    },
  });

  return {
    farmerUser: farmerReg.data.data.user,
    buyerUser: buyerReg.data.data.user,
    farmerToken,
    buyerToken,
    otherBuyerToken,
    adminToken,
    productA: p1.data.data.product,
    productB: p2.data.data.product,
  };
};

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([Product.init(), Order.init(), IdempotencyKey.init()]);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  resetRazorpayClientFactory();
  resetWhatsAppProvider();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_enhancements_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_enhancements';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_enhancements';
  delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
  delete process.env.AUTH_RATE_LIMIT_MAX;

  resetRazorpayClientFactory();
  resetWhatsAppProvider();

  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Notification.deleteMany({}),
    IdempotencyKey.deleteMany({}),
  ]);
});

describe('Phase 1-4 Enhancements: Idempotency, Webhooks, Addresses, Reorder, SSE & Indexes', () => {
  it('enforces Idempotency-Key replay, detects payload conflict (409), and avoids double stock decrement or duplicate gateway calls', async () => {
    const { buyerToken, productA } = await setupMarketplaceActors();

    const orderPayload = {
      items: [{ productId: productA._id, quantity: 5 }],
      deliveryAddress: {
        street: '101 Orchard Lane',
        city: 'Mysuru',
        state: 'Karnataka',
        pincode: '570001',
        phone: '+919800001002',
      },
      deliverySlot: {
        date: '2026-12-22',
        timeSlot: '07:00 AM - 10:00 AM',
      },
      paymentMethod: 'razorpay',
    };

    const key = 'idem-order-key-001';
    const first = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      headers: { 'Idempotency-Key': key },
      body: orderPayload,
    });
    assert.equal(first.status, 201);
    const createdOrderId = first.data.data.orders[0]._id;

    // Duplicate retry with identical key + body replays cached 201 without decrementing stock twice
    const replay = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      headers: { 'Idempotency-Key': key },
      body: orderPayload,
    });
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get('idempotency-replayed'), 'true');
    assert.equal(replay.data.data.orders[0]._id, createdOrderId);

    const stockAfterReplay = await Product.findById(productA._id).lean();
    assert.equal(stockAfterReplay.availableStock, 20);
    assert.equal(await Order.countDocuments({}), 1);

    // Same key with tampered payload must fail with 409 Conflict
    const conflict = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      headers: { 'Idempotency-Key': key },
      body: {
        ...orderPayload,
        items: [{ productId: productA._id, quantity: 6 }],
      },
    });
    assert.equal(conflict.status, 409);

    // Idempotent Razorpay session creation invokes SDK once on replay
    let gatewayCalls = 0;
    setRazorpayClientFactory(() => ({
      orders: {
        async create(opts) {
          gatewayCalls += 1;
          return { id: `order_idem_${opts.amount}`, amount: opts.amount, currency: 'INR' };
        },
      },
    }));

    const payKey = 'idem-pay-key-001';
    const payFirst = await request('/api/payments/create-order', {
      method: 'POST',
      token: buyerToken,
      headers: { 'Idempotency-Key': payKey },
      body: { orderIds: [createdOrderId] },
    });
    assert.equal(payFirst.status, 200);
    const payReplay = await request('/api/payments/create-order', {
      method: 'POST',
      token: buyerToken,
      headers: { 'Idempotency-Key': payKey },
      body: { orderIds: [createdOrderId] },
    });
    assert.equal(payReplay.status, 200);
    assert.equal(payReplay.headers.get('idempotency-replayed'), 'true');
    assert.equal(
      payReplay.data.data.razorpayOrderId,
      payFirst.data.data.razorpayOrderId
    );
    assert.equal(gatewayCalls, 1);
  });

  it('verifies Razorpay raw-body HMAC webhook signatures, reconciles paid/failed/refunded states, and blocks Live keys', async () => {
    const { buyerToken, productA } = await setupMarketplaceActors();

    setRazorpayClientFactory(() => ({
      orders: {
        async create(opts) {
          return { id: 'order_wh_test_123', amount: opts.amount, currency: 'INR' };
        },
      },
    }));

    const ordRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: productA._id, quantity: 4 }],
        deliveryAddress: {
          street: '22 Garden St',
          city: 'Mysuru',
          state: 'Karnataka',
          pincode: '570001',
          phone: '+919800001002',
        },
        deliverySlot: { date: '2026-12-23', timeSlot: '11:00 AM - 02:00 PM' },
        paymentMethod: 'razorpay',
      },
    });
    const orderId = ordRes.data.data.orders[0]._id;

    await request('/api/payments/create-order', {
      method: 'POST',
      token: buyerToken,
      body: { orderIds: [orderId] },
    });

    const capturePayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_captured_001',
            order_id: 'order_wh_test_123',
          },
        },
      },
    });

    // Reject missing or invalid signature
    const badSigRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': '0000invalid_signature',
      },
      body: capturePayload,
    });
    assert.equal(badSigRes.status, 400);

    // Missing webhook secret fails closed
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const missingSecretRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': computeRazorpayWebhookSignature(
          capturePayload,
          prevSecret
        ),
      },
      body: capturePayload,
    });
    assert.equal(missingSecretRes.status, 400);
    process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret;

    // Live Mode key must remain blocked on webhook
    process.env.RAZORPAY_KEY_ID = 'rzp_live_blocked_on_webhook';
    const liveBlockRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': computeRazorpayWebhookSignature(capturePayload),
      },
      body: capturePayload,
    });
    assert.equal(liveBlockRes.status >= 400, true);
    process.env.RAZORPAY_KEY_ID = 'rzp_test_enhancements_key';

    // Valid webhook payment.captured transitions pending -> paid
    const validCaptureRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': computeRazorpayWebhookSignature(capturePayload),
      },
      body: capturePayload,
    });
    assert.equal(validCaptureRes.status, 200);

    const paidOrder = await Order.findById(orderId).lean();
    assert.equal(paidOrder.payment.status, 'paid');
    assert.equal(paidOrder.payment.verificationStatus, 'verified');
    assert.equal(paidOrder.payment.razorpayPaymentId, 'pay_wh_captured_001');

    // Valid webhook refund.processed transitions paid -> refunded
    const refundPayload = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: 'rfnd_wh_001',
            payment_id: 'pay_wh_captured_001',
          },
        },
      },
    });
    const validRefundRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': computeRazorpayWebhookSignature(refundPayload),
      },
      body: refundPayload,
    });
    assert.equal(validRefundRes.status, 200);
    const refundedOrder = await Order.findById(orderId).lean();
    assert.equal(refundedOrder.payment.status, 'refunded');
  });

  it('supports saved delivery addresses CRUD, reorder live stock/price validation, and role enforcement', async () => {
    const {
      farmerToken,
      buyerToken,
      otherBuyerToken,
      productA,
      productB,
    } = await setupMarketplaceActors();

    // Farmers cannot manage buyer checkout addresses
    const farmerBlocked = await request('/api/auth/addresses', {
      token: farmerToken,
    });
    assert.equal(farmerBlocked.status, 403);

    // Save two addresses; first automatically becomes default
    const addHome = await request('/api/auth/addresses', {
      method: 'POST',
      token: buyerToken,
      body: {
        label: 'Home',
        street: '14 Lotus Enclave',
        city: 'Mysuru',
        state: 'Karnataka',
        pincode: '570001',
        phone: '+919800001002',
      },
    });
    assert.equal(addHome.status, 201);
    assert.equal(addHome.data.data.address.isDefault, true);

    const addWork = await request('/api/auth/addresses', {
      method: 'POST',
      token: buyerToken,
      body: {
        label: 'Studio Kitchen',
        street: '88 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        isDefault: true,
      },
    });
    assert.equal(addWork.status, 201);
    const workId = addWork.data.data.address._id;
    assert.equal(addWork.data.data.savedAddresses.length, 2);
    assert.equal(
      addWork.data.data.savedAddresses.find((a) => a._id === workId).isDefault,
      true
    );

    // Deleting default promotes remaining address back to default
    const delWork = await request(`/api/auth/addresses/${workId}`, {
      method: 'DELETE',
      token: buyerToken,
    });
    assert.equal(delWork.status, 200);
    assert.equal(delWork.data.data.savedAddresses.length, 1);
    assert.equal(delWork.data.data.savedAddresses[0].isDefault, true);

    // Place order with Product A (qty 10) and Product B (qty 5), verify batchCode populated
    const ordRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [
          { productId: productA._id, quantity: 10 },
          { productId: productB._id, quantity: 5 },
        ],
        deliveryAddress: {
          street: '14 Lotus Enclave',
          city: 'Mysuru',
          state: 'Karnataka',
          pincode: '570001',
          phone: '+919800001002',
        },
        deliverySlot: { date: '2026-12-23', timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'cod',
      },
    });
    assert.equal(ordRes.status, 201);
    const order = ordRes.data.data.orders[0];
    assert.match(order.items[0].batchCode, /^FD-\d{8}-[A-F0-9]{6}-/);

    // Mutate stock/price before Reorder: Product A stock down to 4 + price raised; Product B out of stock
    await Product.findByIdAndUpdate(productA._id, {
      availableStock: 4,
      pricePerUnit: 95,
    });
    await Product.findByIdAndUpdate(productB._id, { availableStock: 0 });

    // Other buyer cannot reorder another user's order
    const otherReorder = await request(`/api/orders/${order._id}/reorder`, {
      method: 'POST',
      token: otherBuyerToken,
    });
    assert.equal(otherReorder.status, 403);

    const reorderRes = await request(`/api/orders/${order._id}/reorder`, {
      method: 'POST',
      token: buyerToken,
    });
    assert.equal(reorderRes.status, 200);
    const { cartItems, warnings, skippedCount } = reorderRes.data.data;
    assert.equal(cartItems.length, 1);
    assert.equal(cartItems[0].productId, productA._id);
    assert.equal(cartItems[0].quantity, 4);
    assert.equal(cartItems[0].pricePerUnit, 95);
    assert.equal(skippedCount, 1);
    assert.equal(warnings.length >= 2, true);
  });

  it('streams live SSE updates on order transitions, supports Admin notification resend, enforces rate limits, and defines compound indexes', async () => {
    const {
      farmerToken,
      buyerUser,
      buyerToken,
      otherBuyerToken,
      adminToken,
      productA,
    } = await setupMarketplaceActors();

    // Verify MongoDB compound indexes exist
    const prodIndexes = await Product.collection.indexes();
    assert.ok(
      prodIndexes.some(
        (idx) =>
          idx.key.category === 1 &&
          idx.key.isOrganic === 1 &&
          idx.key.pricePerUnit === 1
      )
    );
    const orderIndexes = await Order.collection.indexes();
    assert.ok(
      orderIndexes.some(
        (idx) =>
          idx.key.farmerId === 1 &&
          idx.key.status === 1 &&
          idx.key.createdAt === -1
      )
    );

    const ordRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: productA._id, quantity: 2 }],
        deliveryAddress: {
          street: '55 Silk St',
          city: 'Mysuru',
          state: 'Karnataka',
          pincode: '570001',
          phone: '+919800001002',
        },
        deliverySlot: { date: '2026-12-23', timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'cod',
      },
    });
    const orderId = ordRes.data.data.orders[0]._id;

    // Unauthorized SSE access rejected
    const noAuthStream = await fetch(`${baseUrl}/api/orders/${orderId}/stream`);
    assert.equal(noAuthStream.status, 401);
    const forbiddenStream = await fetch(
      `${baseUrl}/api/orders/${orderId}/stream?token=${encodeURIComponent(otherBuyerToken)}`
    );
    assert.equal(forbiddenStream.status, 403);

    // Connect valid buyer SSE stream and observe live order_update upon status transition
    const ac = new AbortController();
    const sseRes = await fetch(
      `${baseUrl}/api/orders/${orderId}/stream?token=${encodeURIComponent(buyerToken)}`,
      { signal: ac.signal }
    );
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Read initial snapshot event
    while (!buffer.includes('event: snapshot')) {
      const { value, done } = await reader.read();
      assert.equal(done, false);
      buffer += decoder.decode(value, { stream: true });
    }
    assert.match(buffer, /"status":"Placed"/);

    // Farmer confirms order -> SSE pushes order_update without polling
    const statusRes = await request(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'Confirmed' },
    });
    assert.equal(statusRes.status, 200);

    while (!buffer.includes('event: order_update')) {
      const { value, done } = await reader.read();
      assert.equal(done, false);
      buffer += decoder.decode(value, { stream: true });
    }
    assert.match(buffer, /"status":"Confirmed"/);
    ac.abort();

    // Admin Resend failed notification
    const failedNotif = await Notification.create({
      orderId,
      recipientId: buyerUser._id,
      phone: buyerUser.phone,
      eventType: 'order_status_changed',
      notificationType: 'order_confirmed',
      messageBody: 'Order confirmed update',
      status: 'failed',
      errorMessage: 'Simulated transient error',
    });

    setWhatsAppProvider({
      async sendMessage() {
        return { success: true, providerMessageId: 'SM_admin_resent_001' };
      },
    });
    const resendRes = await request(`/api/notifications/${failedNotif._id}/retry`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(resendRes.status, 200);
    assert.equal(resendRes.data.data.notification.status, 'sent');
    assert.equal(
      resendRes.data.data.notification.providerMessageId,
      'SM_admin_resent_001'
    );

    // Rate limiting smoke test on auth endpoints (opt-in flag for test verification)
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    process.env.AUTH_RATE_LIMIT_MAX = '2';
    try {
      const r1 = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'ebuyer@example.com', password: 'wrong' },
      });
      const r2 = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'ebuyer@example.com', password: 'wrong' },
      });
      const r3 = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'ebuyer@example.com', password: 'wrong' },
      });
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 429);
    } finally {
      delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
      delete process.env.AUTH_RATE_LIMIT_MAX;
    }
  });
});
