import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../app.js';
import { FarmerProfile, Product, User } from '../models/index.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_phase_2_verification';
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

const registerFarmer = async (name, email, farmName, district, coords) => {
  const res = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name,
      email,
      password: 'password123',
      phone: '+919876543210',
      role: 'farmer',
      farmName,
      location: { district, state: 'Maharashtra', coordinates: coords },
    },
  });
  return res.data.data;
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
  await User.deleteMany({});
  await FarmerProfile.deleteMany({});
  await Product.deleteMany({});
});

describe('Phase 2: Product CRUD, Search, Filtering, Sorting & Farmer Storefront', () => {
  it('allows farmers to create, list, update, and delete their own products while blocking non-owners and customers', async () => {
    const farmerA = await registerFarmer('Farmer A', 'a@farm.com', 'Alpha Farm', 'Pune', {
      lat: 18.5204,
      lng: 73.8567,
    });
    const farmerB = await registerFarmer('Farmer B', 'b@farm.com', 'Beta Farm', 'Nashik', {
      lat: 19.9975,
      lng: 73.7898,
    });
    const customerRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Customer',
        email: 'cust@example.com',
        password: 'password123',
        phone: '+919988776655',
        role: 'customer',
      },
    });
    const customerToken = customerRes.data.data.token;

    // Customer cannot create a product
    const blockedCustomer = await request('/api/products', {
      method: 'POST',
      token: customerToken,
      body: {
        name: 'Tomatoes',
        category: 'vegetables',
        pricePerUnit: 40,
        unit: 'kg',
        availableStock: 100,
        harvestDate: new Date().toISOString(),
      },
    });
    assert.equal(blockedCustomer.status, 403);

    // Farmer A creates product with bulk discounts
    const createRes = await request('/api/products', {
      method: 'POST',
      token: farmerA.token,
      body: {
        name: 'Organic Roma Tomatoes',
        category: 'vegetables',
        pricePerUnit: 45,
        unit: 'kg',
        availableStock: 120,
        minOrderQty: 2,
        harvestDate: new Date().toISOString(),
        isOrganic: true,
        description: 'Vine-ripened red tomatoes',
        bulkDiscounts: [
          { minQty: 100, discountPercent: 10 },
          { minQty: 50, discountPercent: 5 },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    const productId = createRes.data.data.product._id;
    assert.equal(createRes.data.data.product.bulkDiscounts[0].minQty, 50);
    assert.equal(createRes.data.data.product.bulkDiscounts[1].minQty, 100);

    // Farmer B cannot edit Farmer A's product
    const forbiddenEdit = await request(`/api/products/${productId}`, {
      method: 'PUT',
      token: farmerB.token,
      body: { pricePerUnit: 10 },
    });
    assert.equal(forbiddenEdit.status, 403);

    // Farmer A updates their own product
    const updateRes = await request(`/api/products/${productId}`, {
      method: 'PUT',
      token: farmerA.token,
      body: { pricePerUnit: 50, availableStock: 90 },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.data.product.pricePerUnit, 50);

    // Farmer A fetches /farmer/mine
    const mineRes = await request('/api/products/farmer/mine', {
      token: farmerA.token,
    });
    assert.equal(mineRes.status, 200);
    assert.equal(mineRes.data.data.products.length, 1);

    // Farmer A deletes product
    const deleteRes = await request(`/api/products/${productId}`, {
      method: 'DELETE',
      token: farmerA.token,
    });
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.data.data.deleted, true);
  });

  it('supports marketplace search, category/organic filters, freshness/price/distance sorting, and farmer storefront', async () => {
    const puneFarmer = await registerFarmer('Pune Farmer', 'pune@farm.com', 'Sahyadri Greens', 'Pune', {
      lat: 18.5204,
      lng: 73.8567,
    });
    const nagpurFarmer = await registerFarmer('Nagpur Farmer', 'nagpur@farm.com', 'Orange Belt Farm', 'Nagpur', {
      lat: 21.1458,
      lng: 79.0882,
    });

    const today = new Date();
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

    await request('/api/products', {
      method: 'POST',
      token: puneFarmer.token,
      body: {
        name: 'Fresh Spinach',
        category: 'vegetables',
        pricePerUnit: 30,
        unit: 'kg',
        availableStock: 50,
        harvestDate: threeDaysAgo.toISOString(),
        isOrganic: true,
      },
    });

    await request('/api/products', {
      method: 'POST',
      token: nagpurFarmer.token,
      body: {
        name: 'Nagpur Oranges',
        category: 'fruits',
        pricePerUnit: 80,
        unit: 'kg',
        availableStock: 200,
        harvestDate: today.toISOString(),
        isOrganic: false,
      },
    });

    // Category filter
    const fruitsRes = await request('/api/products?category=fruits');
    assert.equal(fruitsRes.status, 200);
    assert.equal(fruitsRes.data.data.products.length, 1);
    assert.equal(fruitsRes.data.data.products[0].name, 'Nagpur Oranges');

    // Organic filter
    const organicRes = await request('/api/products?isOrganic=true');
    assert.equal(organicRes.data.data.products.length, 1);
    assert.equal(organicRes.data.data.products[0].name, 'Fresh Spinach');

    // Search by district
    const searchRes = await request('/api/products?q=Sahyadri');
    assert.equal(searchRes.data.data.products.length, 1);

    // Sort by price ascending
    const priceAscRes = await request('/api/products?sort=price_asc');
    assert.equal(priceAscRes.data.data.products[0].pricePerUnit, 30);

    // Sort by freshness (newest harvestDate first)
    const freshRes = await request('/api/products?sort=freshness');
    assert.equal(freshRes.data.data.products[0].name, 'Nagpur Oranges');

    // Sort by distance from Mumbai (19.0760, 72.8777 -> Pune is much closer than Nagpur)
    const distanceRes = await request(
      '/api/products?sort=distance&lat=19.076&lng=72.8777'
    );
    assert.equal(distanceRes.data.data.products[0].name, 'Fresh Spinach');
    assert.ok(distanceRes.data.data.products[0].distanceKm < 200);

    // Single product detail + Farmer storefront
    const prodId = distanceRes.data.data.products[0]._id;
    const detailRes = await request(`/api/products/${prodId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.data.product.farmerProfileId.farmName, 'Sahyadri Greens');

    const storefrontRes = await request(`/api/farmers/${puneFarmer.farmerProfile._id}`);
    assert.equal(storefrontRes.status, 200);
    assert.equal(storefrontRes.data.data.products.length, 1);
  });
});
