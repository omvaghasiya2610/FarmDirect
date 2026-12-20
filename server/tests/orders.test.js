import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import { FarmerProfile, Order, Product, Review, User } from '../models/index.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_3_verification';
process.env.NODE_ENV = 'test';
process.env.PLATFORM_COMMISSION_PERCENT = '5';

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

const nextDayISO = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
};

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Review.deleteMany({}),
  ]);
});

describe('Phase 3: Cart Checkout, Order Creation, Stock Decrement, Delivery Scheduling & Reviews', () => {
  it('splits multi-farmer cart into per-farmer orders, applies bulk tiers, decrements stock, and computes commission', async () => {
    const f1 = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Farmer One',
        email: 'f1@farm.com',
        password: 'password123',
        phone: '+919811111111',
        role: 'farmer',
        farmName: 'Farm One',
        location: { district: 'Nashik', state: 'Maharashtra' },
      },
    });
    const f2 = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Farmer Two',
        email: 'f2@farm.com',
        password: 'password123',
        phone: '+919822222222',
        role: 'farmer',
        farmName: 'Farm Two',
        location: { district: 'Pune', state: 'Maharashtra' },
      },
    });
    const buyer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Asha Buyer',
        email: 'asha@buyer.com',
        password: 'password123',
        phone: '+919833333333',
        role: 'customer',
      },
    });

    const f1Token = f1.data.data.token;
    const f2Token = f2.data.data.token;
    const buyerToken = buyer.data.data.token;

    const p1 = await request('/api/products', {
      method: 'POST',
      token: f1Token,
      body: {
        name: 'Tomatoes',
        category: 'vegetables',
        pricePerUnit: 40,
        unit: 'kg',
        availableStock: 100,
        harvestDate: new Date().toISOString(),
        bulkDiscounts: [{ minQty: 50, discountPercent: 10 }],
      },
    });
    const p2 = await request('/api/products', {
      method: 'POST',
      token: f2Token,
      body: {
        name: 'Mangoes',
        category: 'fruits',
        pricePerUnit: 120,
        unit: 'dozen',
        availableStock: 20,
        harvestDate: new Date().toISOString(),
      },
    });

    const p1Id = p1.data.data.product._id;
    const p2Id = p2.data.data.product._id;

    // Order exceeding available stock fails without decrementing p1
    const failOrder = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [
          { productId: p1Id, quantity: 50 },
          { productId: p2Id, quantity: 99 },
        ],
        deliveryAddress: {
          street: '10 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919833333333',
        },
        deliverySlot: {
          date: nextDayISO(),
          timeSlot: '07:00 AM - 10:00 AM',
        },
      },
    });
    assert.equal(failOrder.status, 409);
    const p1AfterFail = await Product.findById(p1Id);
    assert.equal(p1AfterFail.availableStock, 100);

    // Valid multi-farmer checkout (50 kg Tomatoes with 10% bulk discount + 2 dozen Mangoes)
    const orderRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [
          { productId: p1Id, quantity: 50 },
          { productId: p2Id, quantity: 2 },
        ],
        deliveryAddress: {
          street: '10 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919833333333',
        },
        deliverySlot: {
          date: nextDayISO(),
          timeSlot: '07:00 AM - 10:00 AM',
        },
        paymentMethod: 'cod',
      },
    });

    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.data.orders.length, 2);

    const tomatoOrder = orderRes.data.data.orders.find(
      (o) => o.items[0].name === 'Tomatoes'
    );
    // 50 * 40 = 2000 gross, 10% discount = 200, net = 1800, free delivery >= 500, 5% commission = 90, farmer payout = 1710
    assert.equal(tomatoOrder.totals.itemsTotal, 2000);
    assert.equal(tomatoOrder.totals.discountTotal, 200);
    assert.equal(tomatoOrder.totals.deliveryFee, 0);
    assert.equal(tomatoOrder.totals.platformCommissionAmount, 90);
    assert.equal(tomatoOrder.totals.farmerPayoutAmount, 1710);
    assert.equal(tomatoOrder.totals.grandTotal, 1800);

    // Stock decremented accurately
    assert.equal((await Product.findById(p1Id)).availableStock, 50);
    assert.equal((await Product.findById(p2Id)).availableStock, 18);

    // Farmer advances status flow: Placed -> Confirmed -> Packed -> Out for Delivery -> Delivered
    for (const nextStatus of [
      'Confirmed',
      'Packed',
      'Out for Delivery',
      'Delivered',
    ]) {
      const stepRes = await request(`/api/orders/${tomatoOrder._id}/status`, {
        method: 'PATCH',
        token: f1Token,
        body: { status: nextStatus },
      });
      assert.equal(stepRes.status, 200);
      assert.equal(stepRes.data.data.order.status, nextStatus);
    }

    // COD automatically marked paid & farmer earnings credited upon delivery
    const deliveredOrder = await Order.findById(tomatoOrder._id);
    assert.equal(deliveredOrder.payment.status, 'paid');
    const updatedProfile = await FarmerProfile.findOne({
      userId: f1.data.data.user._id,
    });
    assert.equal(updatedProfile.totalEarnings, 1710);

    // Buyer submits product review after delivery
    const reviewRes = await request(`/api/orders/${tomatoOrder._id}/reviews`, {
      method: 'POST',
      token: buyerToken,
      body: { productId: p1Id, rating: 5, comment: 'Super fresh!' },
    });
    assert.equal(reviewRes.status, 201);
    assert.equal((await Product.findById(p1Id)).rating, 5);

    // Buyer cancels the second order (still Placed) -> stock restored
    const mangoOrder = orderRes.data.data.orders.find(
      (o) => o.items[0].name === 'Mangoes'
    );
    const cancelRes = await request(`/api/orders/${mangoOrder._id}/status`, {
      method: 'PATCH',
      token: buyerToken,
      body: { status: 'Cancelled' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.data.order.status, 'Cancelled');
    assert.equal((await Product.findById(p2Id)).availableStock, 20);
  });
});
