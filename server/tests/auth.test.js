import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import {
  User,
  FarmerProfile,
  Product,
  Order,
  BulkRequest,
  Review,
  Notification,
} from '../models/index.js';
import { restrictTo, requireApprovedFarmer } from '../middleware/auth.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_1_verification';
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
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  await User.deleteMany({});
  await FarmerProfile.deleteMany({});
});

describe('Phase 1: Models, Auth & Role-Based Access', () => {
  it('exports all 7 Mongoose models cleanly', () => {
    assert.ok(User.modelName === 'User');
    assert.ok(FarmerProfile.modelName === 'FarmerProfile');
    assert.ok(Product.modelName === 'Product');
    assert.ok(Order.modelName === 'Order');
    assert.ok(BulkRequest.modelName === 'BulkRequest');
    assert.ok(Review.modelName === 'Review');
    assert.ok(Notification.modelName === 'Notification');
  });

  it('responds to /api/health', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.data.status, 'ok');
  });

  it('registers a customer, hashes password, and issues JWT', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Asha Rao',
        email: 'asha@example.com',
        password: 'password123',
        phone: '+919876543210',
        role: 'customer',
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.ok(res.data.data.token);
    assert.equal(res.data.data.user.role, 'customer');
    assert.equal(res.data.data.user.password, undefined);

    const dbUser = await User.findOne({ email: 'asha@example.com' }).select('+password');
    assert.notEqual(dbUser.password, 'password123');
    assert.equal(await dbUser.comparePassword('password123'), true);
  });

  it('registers a farmer with linked FarmerProfile (pending approval) and blocks incomplete farmer registration', async () => {
    // Missing farmName/location should fail without creating orphan User
    const badRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Ramesh Patel',
        email: 'ramesh@farm.com',
        password: 'password123',
        phone: '+919811112222',
        role: 'farmer',
      },
    });
    assert.equal(badRes.status, 400);
    assert.equal(await User.countDocuments({ email: 'ramesh@farm.com' }), 0);

    // Complete farmer payload succeeds
    const goodRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Ramesh Patel',
        email: 'ramesh@farm.com',
        password: 'password123',
        phone: '+919811112222',
        role: 'farmer',
        farmName: 'Green Valley Farm',
        location: { district: 'Nashik', state: 'Maharashtra' },
        farmSizeAcres: 12,
        certifications: ['Organic Certified'],
      },
    });
    assert.equal(goodRes.status, 201);
    assert.equal(goodRes.data.data.user.role, 'farmer');
    assert.equal(goodRes.data.data.farmerProfile.farmName, 'Green Valley Farm');
    assert.equal(goodRes.data.data.farmerProfile.isApproved, false);
  });

  it('registers a restaurant buyer with businessName', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Chef Vikram',
        email: 'vikram@bistro.com',
        password: 'password123',
        phone: '+919800001111',
        role: 'restaurant',
        businessName: 'Harvest Bistro',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.data.user.role, 'restaurant');
    assert.equal(res.data.data.user.businessName, 'Harvest Bistro');
  });

  it('prevents self-registration as admin and rejects duplicate emails', async () => {
    const adminRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Hacker',
        email: 'hacker@example.com',
        password: 'password123',
        phone: '+919999999999',
        role: 'admin',
      },
    });
    assert.equal(adminRes.status, 403);

    await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'First User',
        email: 'dup@example.com',
        password: 'password123',
        phone: '+919876543210',
      },
    });

    const dupRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Second User',
        email: 'dup@example.com',
        password: 'password123',
        phone: '+919876543210',
      },
    });
    assert.equal(dupRes.status, 409);
  });

  it('logs in user, returns profile on /api/auth/me, and updates profile', async () => {
    await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Kisan Singh',
        email: 'kisan@farm.com',
        password: 'password123',
        phone: '+919822223333',
        role: 'farmer',
        farmName: 'Sunrise Orchard',
        location: { district: 'Shimla', state: 'Himachal Pradesh' },
      },
    });

    // Unauthenticated access rejected
    const unauth = await request('/api/auth/me');
    assert.equal(unauth.status, 401);

    // Wrong password rejected
    const wrongPass = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'kisan@farm.com', password: 'wrongpassword' },
    });
    assert.equal(wrongPass.status, 401);

    // Valid login
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'kisan@farm.com', password: 'password123' },
    });
    assert.equal(loginRes.status, 200);
    const token = loginRes.data.data.token;
    assert.ok(token);

    // Profile fetch
    const meRes = await request('/api/auth/me', { token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.data.user.email, 'kisan@farm.com');
    assert.equal(meRes.data.data.farmerProfile.farmName, 'Sunrise Orchard');

    // Profile update
    const updateRes = await request('/api/auth/profile', {
      method: 'PUT',
      token,
      body: {
        name: 'Kisan Singh Updated',
        farmName: 'Sunrise Organic Orchard',
        bio: 'Grown in Himalayan foothills',
      },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.data.user.name, 'Kisan Singh Updated');
    assert.equal(updateRes.data.data.farmerProfile.farmName, 'Sunrise Organic Orchard');
  });

  it('enforces role-based authorization middleware', () => {
    const guard = restrictTo('farmer', 'admin');
    let nextErr = null;
    guard({ user: { role: 'customer' } }, {}, (err) => {
      nextErr = err;
    });
    assert.equal(nextErr.statusCode, 403);

    let allowedErr = null;
    guard({ user: { role: 'farmer' } }, {}, (err) => {
      allowedErr = err || null;
    });
    assert.equal(allowedErr, null);

    let unapprovedErr = null;
    requireApprovedFarmer(
      { user: { role: 'farmer' }, farmerProfile: { isApproved: false } },
      {},
      (err) => {
        unapprovedErr = err;
      }
    );
    assert.equal(unapprovedErr.statusCode, 403);
  });
});
