import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import {
  BulkRequest,
  FarmerProfile,
  Notification,
  Order,
  Product,
  Review,
  User,
} from '../models/index.js';
import { seedDatabase } from '../seed/seedData.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_8_verification';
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
    BulkRequest.deleteMany({}),
    Review.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe('Phase 8: Admin Panel, Farmer Approvals, Order Monitoring & Seed Script', () => {
  it('seeds complete dataset and lets Admin approve/reject farmers, monitor orders, and manage user status', async () => {
    const seeded = await seedDatabase({ clearExisting: true });
    assert.equal(seeded.skipped, false);
    assert.equal(seeded.counts.users, 7);
    assert.equal(seeded.counts.farmers, 3);
    assert.equal(seeded.counts.orders, 5);

    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@farmdirect.in', password: 'Admin@123' },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.data.token;

    const farmerLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ramesh@farmdirect.in', password: 'Farmer@123' },
    });
    const farmerToken = farmerLogin.data.data.token;

    // Non-admin blocked from /api/admin/overview
    const blocked = await request('/api/admin/overview', { token: farmerToken });
    assert.equal(blocked.status, 403);

    // Admin overview returns metrics including active logins
    const overviewRes = await request('/api/admin/overview', { token: adminToken });
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.data.data.farmers.pending, 1);
    assert.equal(overviewRes.data.data.farmers.approved, 2);
    assert.equal(overviewRes.data.data.orders.total, 5);
    assert.equal(overviewRes.data.data.users.currentlySignedIn, 2);

    // signedInOnly filter lists currently signed in users with login counts
    const signedUsersRes = await request('/api/admin/users?signedInOnly=true', {
      token: adminToken,
    });
    assert.equal(signedUsersRes.status, 200);
    assert.equal(signedUsersRes.data.data.users.length, 2);
    assert.ok(signedUsersRes.data.data.users.every((u) => u.loginCount >= 1 && u.lastLoginAt));

    // Farmer signs out -> currentlySignedIn drops to 1
    await request('/api/auth/logout', { method: 'POST', token: farmerToken });
    const afterLogout = await request('/api/admin/overview', { token: adminToken });
    assert.equal(afterLogout.data.data.users.currentlySignedIn, 1);

    // Admin fetches pending farmer and approves them
    const pendingFarmersRes = await request('/api/admin/farmers?status=pending', {
      token: adminToken,
    });
    assert.equal(pendingFarmersRes.status, 200);
    assert.equal(pendingFarmersRes.data.data.farmers.length, 1);
    const pendingProfileId = pendingFarmersRes.data.data.farmers[0]._id;

    const approveRes = await request(
      `/api/admin/farmers/${pendingProfileId}/approval`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'approve' },
      }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.data.farmerProfile.isApproved, true);
    assert.equal(approveRes.data.data.farmerProfile.approvalStatus, 'approved');

    // Admin monitors orders
    const ordersRes = await request('/api/admin/orders', { token: adminToken });
    assert.equal(ordersRes.status, 200);
    assert.equal(ordersRes.data.data.orders.length, 5);

    // Admin suspends and reactivates a customer account
    const customer = await User.findOne({ email: 'asha@farmdirect.in' });
    const toggleRes = await request(`/api/admin/users/${customer._id}/toggle-active`, {
      method: 'PATCH',
      token: adminToken,
    });
    assert.equal(toggleRes.status, 200);
    assert.equal(toggleRes.data.data.user.isActive, false);

    // Suspended user cannot log in
    const blockedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'asha@farmdirect.in', password: 'Customer@123' },
    });
    assert.equal(blockedLogin.status, 403);

    // Malformed JSON returns 400 cleanly (never 500)
    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": bad-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonBody.success, false);
    assert.ok(jwt.decode(adminToken).role === 'admin');
  });
});
