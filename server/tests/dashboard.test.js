import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import {
  FarmerProfile,
  Notification,
  Order,
  Product,
  User,
} from '../models/index.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_7_verification';
process.env.NODE_ENV = 'test';
process.env.WHATSAPP_RETRY_DELAY_MS = '5';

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
    Notification.deleteMany({}),
  ]);
});

describe('Phase 7: Farmer Dashboard Analytics, Charts & Payout History', () => {
  it('computes KPI cards, 6-month sales trend, top-selling products, category earnings, low-stock alerts, and payout history', async () => {
    const farmer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Dashboard Farmer',
        email: 'dash@farm.com',
        password: 'password123',
        phone: '+919811113333',
        role: 'farmer',
        farmName: 'Harvest Analytics Farm',
        location: { district: 'Pune', state: 'Maharashtra' },
      },
    });
    const buyer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Dash Buyer',
        email: 'dashbuyer@example.com',
        password: 'password123',
        phone: '+919822224444',
        role: 'customer',
      },
    });

    const farmerToken = farmer.data.data.token;
    const buyerToken = buyer.data.data.token;

    const pVeg = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        name: 'Bell Peppers',
        category: 'vegetables',
        pricePerUnit: 80,
        unit: 'kg',
        availableStock: 20, // After ordering 10, stock drops to 10 (triggers low-stock alert!)
        harvestDate: new Date().toISOString(),
      },
    });
    const pFruit = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        name: 'Pomegranates',
        category: 'fruits',
        pricePerUnit: 120,
        unit: 'kg',
        availableStock: 50,
        harvestDate: new Date().toISOString(),
      },
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [
          { productId: pVeg.data.data.product._id, quantity: 10 }, // 800
          { productId: pFruit.data.data.product._id, quantity: 5 }, // 600
        ],
        deliveryAddress: {
          street: '5 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919822224444',
        },
        deliverySlot: {
          date: tomorrow.toISOString().split('T')[0],
          timeSlot: '07:00 AM - 10:00 AM',
        },
      },
    });

    // Customer cannot access farmer dashboard endpoint
    const forbidden = await request('/api/farmers/dashboard/analytics', {
      token: buyerToken,
    });
    assert.equal(forbidden.status, 403);

    const dashRes = await request('/api/farmers/dashboard/analytics', {
      token: farmerToken,
    });
    assert.equal(dashRes.status, 200);
    const data = dashRes.data.data;

    // 800 + 600 = 1400 gross, 5% commission = 70, net payout = 1330
    assert.equal(data.cards.totalSales, 1400);
    assert.equal(data.cards.thisMonthEarnings, 1330);
    assert.equal(data.cards.pendingOrders, 1);
    assert.equal(data.cards.lowStockCount, 1);
    assert.equal(data.lowStockAlerts[0].name, 'Bell Peppers');
    assert.equal(data.charts.monthlySalesTrend.length, 6);
    assert.equal(data.charts.topSellingProducts[0].name, 'Bell Peppers');
    assert.equal(data.charts.earningsByCategory.length, 2);
    assert.equal(data.payoutHistory.length, 1);
    assert.equal(data.payoutHistory[0].farmerPayoutAmount, 1330);
  });
});
