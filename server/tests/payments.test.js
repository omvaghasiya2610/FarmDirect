import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import { FarmerProfile, Order, Product, User } from '../models/index.js';
import {
  computeRazorpaySignature,
  resetRazorpayClientFactory,
  setRazorpayClientFactory,
} from '../services/paymentService.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_4_verification';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_for_hmac_verification';
process.env.RAZORPAY_KEY_ID = 'rzp_test_phase4_valid_key';
process.env.NODE_ENV = 'test';

let mongoServer;
let server;
let baseUrl;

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

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  resetRazorpayClientFactory();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  setRazorpayClientFactory(() => ({
    orders: {
      async create(opts) {
        return {
          id: `order_rzp_${opts.amount}`,
          amount: opts.amount,
          currency: opts.currency,
        };
      },
    },
    payments: {
      async refund(paymentId, opts) {
        return {
          id: `rfnd_rzp_${paymentId}`,
          payment_id: paymentId,
          amount: opts.amount,
          status: 'processed',
        };
      },
    },
  }));
  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
  ]);
});

describe('Phase 4: Razorpay Order Creation, Server Signature Verification, Failure & Refund', () => {
  it('verifies valid HMAC-SHA256 signatures, rejects tampered signatures, and processes refunds', async () => {
    const farmer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Farmer Pay',
        email: 'payfarmer@farm.com',
        password: 'password123',
        phone: '+919811111111',
        role: 'farmer',
        farmName: 'Pay Valley',
        location: { district: 'Pune', state: 'Maharashtra' },
      },
    });
    const buyer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Buyer Pay',
        email: 'paybuyer@example.com',
        password: 'password123',
        phone: '+919822222222',
        role: 'customer',
      },
    });

    const farmerToken = farmer.data.data.token;
    const buyerToken = buyer.data.data.token;

    const prod = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        name: 'Alphonso Mangoes',
        category: 'fruits',
        pricePerUnit: 600,
        unit: 'dozen',
        availableStock: 50,
        harvestDate: new Date().toISOString(),
      },
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const orderRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: prod.data.data.product._id, quantity: 1 }],
        deliveryAddress: {
          street: '100 FC Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411004',
          phone: '+919822222222',
        },
        deliverySlot: {
          date: tomorrow.toISOString().split('T')[0],
          timeSlot: '07:00 AM - 10:00 AM',
        },
        paymentMethod: 'razorpay',
      },
    });

    const orderId = orderRes.data.data.orders[0]._id;

    // Create Razorpay gateway order
    const payOrderRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: buyerToken,
      body: { orderIds: [orderId] },
    });
    assert.equal(payOrderRes.status, 200);
    assert.equal(payOrderRes.data.data.amountPaise, 60000);
    const rzpOrderId = payOrderRes.data.data.razorpayOrderId;
    assert.ok(rzpOrderId);

    // Tampered signature must be rejected (400) and mark payment failed
    const tamperedRes = await request('/api/payments/verify', {
      method: 'POST',
      token: buyerToken,
      body: {
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_test_12345',
        razorpay_signature: 'invalid_tampered_signature',
        orderIds: [orderId],
      },
    });
    assert.equal(tamperedRes.status, 400);
    assert.equal((await Order.findById(orderId)).payment.status, 'failed');

    // Valid signature passes server verification and marks payment paid
    const validPaymentId = 'pay_test_valid_999';
    const validSignature = computeRazorpaySignature(rzpOrderId, validPaymentId);
    const verifyRes = await request('/api/payments/verify', {
      method: 'POST',
      token: buyerToken,
      body: {
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: validPaymentId,
        razorpay_signature: validSignature,
        orderIds: [orderId],
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.data.verified, true);
    const paidOrder = await Order.findById(orderId);
    assert.equal(paidOrder.payment.status, 'paid');
    assert.equal(paidOrder.payment.razorpayPaymentId, validPaymentId);

    // Farmer issues refund -> payment status becomes 'refunded'
    const refundRes = await request('/api/payments/refund', {
      method: 'POST',
      token: farmerToken,
      body: { orderId },
    });
    assert.equal(refundRes.status, 200);
    assert.equal((await Order.findById(orderId)).payment.status, 'refunded');
  });
});
