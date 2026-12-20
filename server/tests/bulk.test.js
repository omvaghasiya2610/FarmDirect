import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import {
  BulkRequest,
  FarmerProfile,
  Notification,
  Order,
  Product,
  User,
} from '../models/index.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_6_verification';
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
    BulkRequest.deleteMany({}),
    Order.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe('Phase 6: Restaurant Bulk Requests, Counter-Offer Negotiation & Order Conversion', () => {
  it('supports bulk quote request, farmer counter-offer, buyer acceptance, order conversion, and rejects customer access', async () => {
    const farmer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bulk Farmer',
        email: 'bulkfarmer@farm.com',
        password: 'password123',
        phone: '+919811112222',
        role: 'farmer',
        farmName: 'Wholesale Acres',
        location: { district: 'Nashik', state: 'Maharashtra' },
      },
    });
    const restaurant = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Chef Arjun',
        email: 'chef@kitchen.com',
        password: 'password123',
        phone: '+919822223333',
        role: 'restaurant',
        businessName: 'Earth Table Bistro',
        address: {
          street: '88 Residency Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560025',
        },
      },
    });
    const regularCustomer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Home Buyer',
        email: 'home@buyer.com',
        password: 'password123',
        phone: '+919833334444',
        role: 'customer',
      },
    });

    const farmerToken = farmer.data.data.token;
    const restToken = restaurant.data.data.token;
    const custToken = regularCustomer.data.data.token;

    const prod = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        name: 'Red Onions',
        category: 'vegetables',
        pricePerUnit: 40,
        unit: 'kg',
        availableStock: 500,
        harvestDate: new Date().toISOString(),
        bulkDiscounts: [
          { minQty: 50, discountPercent: 5 },
          { minQty: 100, discountPercent: 10 },
        ],
      },
    });
    const prodId = prod.data.data.product._id;

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);

    // Regular customer cannot create bulk quote request
    const blockedCust = await request('/api/bulk-requests', {
      method: 'POST',
      token: custToken,
      body: {
        productId: prodId,
        quantity: 100,
        proposedPricePerUnit: 34,
        requiredDeliveryDate: nextWeek.toISOString().split('T')[0],
      },
    });
    assert.equal(blockedCust.status, 403);

    // Restaurant submits weekly recurring bulk request for 150 kg at ₹32/kg
    const createRes = await request('/api/bulk-requests', {
      method: 'POST',
      token: restToken,
      body: {
        productId: prodId,
        quantity: 150,
        proposedPricePerUnit: 32,
        requiredDeliveryDate: nextWeek.toISOString().split('T')[0],
        recurring: 'weekly',
        notes: 'Need Grade-A sorted onions every Monday morning',
      },
    });
    assert.equal(createRes.status, 201);
    const bulkId = createRes.data.data.bulkRequest._id;
    assert.equal(createRes.data.data.bulkRequest.status, 'pending');
    assert.equal(createRes.data.data.bulkRequest.recurring, 'weekly');

    // Farmer sends counter-offer at ₹35/kg
    const counterRes = await request(`/api/bulk-requests/${bulkId}/respond`, {
      method: 'PATCH',
      token: farmerToken,
      body: {
        action: 'counter',
        counterPricePerUnit: 35,
        farmerNotes: 'Best fresh harvest wholesale rate is ₹35/kg including bags.',
      },
    });
    assert.equal(counterRes.status, 200);
    assert.equal(counterRes.data.data.bulkRequest.status, 'countered');
    assert.equal(counterRes.data.data.bulkRequest.counterPricePerUnit, 35);

    // Restaurant accepts counter-offer
    const acceptCounter = await request(`/api/bulk-requests/${bulkId}/buyer-action`, {
      method: 'PATCH',
      token: restToken,
      body: { action: 'accept_counter' },
    });
    assert.equal(acceptCounter.status, 200);
    assert.equal(acceptCounter.data.data.bulkRequest.status, 'accepted');
    assert.equal(acceptCounter.data.data.bulkRequest.agreedPricePerUnit, 35);

    // Restaurant converts accepted quote into official Order
    const convertRes = await request(`/api/bulk-requests/${bulkId}/convert`, {
      method: 'POST',
      token: restToken,
      body: { paymentMethod: 'cod' },
    });
    assert.equal(convertRes.status, 201);
    const createdOrder = convertRes.data.data.order;
    assert.equal(createdOrder.isBulkOrder, true);
    assert.equal(createdOrder.totals.grandTotal, 150 * 35); // 5250
    assert.equal((await Product.findById(prodId)).availableStock, 350);
    assert.equal(
      (await BulkRequest.findById(bulkId)).status,
      'converted_to_order'
    );
  });
});
