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
import {
  resetWhatsAppProvider,
  setWhatsAppProvider,
} from '../services/whatsappProvider.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_5_verification';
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
  resetWhatsAppProvider();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  resetWhatsAppProvider();
  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe('Phase 5: Swappable WhatsApp Notifications, Retries & Resilience', () => {
  it('logs WhatsApp notifications on order placed and every status update, and retries/handles failures without breaking orders', async () => {
    const farmer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Farmer Notif',
        email: 'fnotif@farm.com',
        password: 'password123',
        phone: '+919811110000',
        role: 'farmer',
        farmName: 'Notif Harvest Farm',
        location: { district: 'Nashik', state: 'Maharashtra' },
      },
    });
    const buyer = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Buyer Notif',
        email: 'bnotif@example.com',
        password: 'password123',
        phone: '+919822220000',
        role: 'customer',
      },
    });

    const farmerToken = farmer.data.data.token;
    const buyerToken = buyer.data.data.token;

    const prod = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        name: 'Fresh Carrots',
        category: 'vegetables',
        pricePerUnit: 50,
        unit: 'kg',
        availableStock: 100,
        harvestDate: new Date().toISOString(),
      },
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    // 1. Place order -> creates 2 sent WhatsApp notifications (customer + farmer)
    const orderRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: prod.data.data.product._id, quantity: 5 }],
        deliveryAddress: {
          street: '20 Park Street',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919822220000',
        },
        deliverySlot: {
          date: tomorrow.toISOString().split('T')[0],
          timeSlot: '07:00 AM - 10:00 AM',
        },
      },
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.data.orders[0]._id;

    const placedLogs = await Notification.find({ orderId }).lean();
    assert.equal(placedLogs.length, 2);
    assert.ok(placedLogs.every((n) => n.status === 'sent' && n.channel === 'whatsapp'));

    // 2. Swap provider to a transient-failing stub (fails 2 times, succeeds on 3rd attempt!)
    let callCount = 0;
    setWhatsAppProvider({
      async sendMessage() {
        callCount += 1;
        if (callCount < 3) {
          throw new Error('Simulated Twilio 503 temporary outage');
        }
        return { success: true, providerMessageId: 'SM_retried_success' };
      },
    });

    const confirmRes = await request(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'Confirmed' },
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(callCount, 3);

    const retriedNotif = await Notification.findOne({
      orderId,
      eventType: 'order_status_changed',
    }).lean();
    assert.equal(retriedNotif.status, 'sent');
    assert.equal(retriedNotif.retryCount, 2);
    assert.equal(retriedNotif.providerMessageId, 'SM_retried_success');

    // 3. Swap provider to permanent failure -> order status update MUST still succeed & log failed notification
    setWhatsAppProvider({
      async sendMessage() {
        throw new Error('Permanent WhatsApp gateway failure');
      },
    });

    const packRes = await request(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { status: 'Packed' },
    });
    assert.equal(packRes.status, 200);
    assert.equal(packRes.data.data.order.status, 'Packed');

    const failedNotif = await Notification.findOne({
      orderId,
      status: 'failed',
    }).lean();
    assert.ok(failedNotif);
    assert.equal(failedNotif.retryCount, 3);
    assert.match(failedNotif.errorMessage, /Permanent WhatsApp gateway failure/);

    // 4. Restore working provider and manually retry failed notification via API
    resetWhatsAppProvider();
    const retryRes = await request(`/api/notifications/${failedNotif._id}/retry`, {
      method: 'POST',
      token: buyerToken,
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.data.notification.status, 'sent');

    // 5. Buyer can fetch /api/notifications/my
    const myNotifs = await request('/api/notifications/my', { token: buyerToken });
    assert.equal(myNotifs.status, 200);
    assert.equal(myNotifs.data.data.notifications.length, 3);
  });
});
