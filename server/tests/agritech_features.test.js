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
  computeRazorpaySignature,
  resetRazorpayClientFactory,
  setRazorpayClientFactory,
} from '../services/paymentService.js';
import { resetWhatsAppProvider } from '../services/whatsappProvider.js';

process.env.JWT_SECRET = 'test_jwt_secret_for_agritech_features';
process.env.RAZORPAY_KEY_ID = 'rzp_test_agritech_key';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_agritech';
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

const setupActors = async () => {
  const farmerReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Agritech Farmer',
      email: 'agrifarmer@farm.com',
      password: 'password123',
      phone: '+919800002001',
      role: 'farmer',
      farmName: 'Sahyadri Future Harvests',
      location: { district: 'Pune', state: 'Maharashtra', pincode: '412108' },
    },
  });
  const buyerReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Agritech Buyer',
      email: 'agribuyer@example.com',
      password: 'password123',
      phone: '+919800002002',
      role: 'customer',
    },
  });
  const restReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Agritech Chef',
      email: 'agrichef@example.com',
      password: 'password123',
      phone: '+919800002003',
      role: 'restaurant',
      businessName: 'Zero Waste Bistro',
    },
  });
  const adminUser = await User.create({
    name: 'Agritech Admin',
    email: 'agriadmin@farmdirect.com',
    password: 'password123',
    phone: '+919800002004',
    role: 'admin',
  });
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: adminUser.email, password: 'password123' },
  });

  await FarmerProfile.findOneAndUpdate(
    { userId: farmerReg.data.data.user._id },
    { isApproved: true }
  );

  return {
    farmerToken: farmerReg.data.data.token,
    buyerToken: buyerReg.data.data.token,
    restToken: restReg.data.data.token,
    adminToken: adminLogin.data.data.token,
    farmerId: farmerReg.data.data.user._id,
    farmerProfileId: farmerReg.data.data.farmerProfile._id,
  };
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
  resetWhatsAppProvider();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  resetRazorpayClientFactory();
  resetWhatsAppProvider();
  await Promise.all([
    User.deleteMany({}),
    FarmerProfile.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe('Feature 2 & 3 Integration Tests: Pre-Harvest Crop Reservations & Flash Rescue Deals', () => {
  it('supports pre-harvest crop reservations with deposit accounting, Razorpay Test Mode, atomic over-booking guard, cancellation rollback, and harvest status notifications', async () => {
    const { farmerToken, buyerToken, restToken } = await setupActors();

    const futureHarvest = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const futureHarvestISO = futureHarvest.toISOString().split('T')[0];
    const tooEarlyISO = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    // Reject missing expectedHarvestDate or invalid deposit %
    const badPre = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        listingType: 'pre_harvest',
        name: 'Future Alphonso Box',
        category: 'fruits',
        pricePerUnit: 500,
        unit: 'dozen',
        availableStock: 20,
      },
    });
    assert.equal(badPre.status, 400);

    // Create valid pre-harvest listing (25% deposit)
    const preRes = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        listingType: 'pre_harvest',
        name: 'Pre-Harvest Alphonso Box',
        category: 'fruits',
        pricePerUnit: 500,
        unit: 'dozen',
        availableStock: 20,
        minOrderQty: 1,
        expectedHarvestDate: futureHarvestISO,
        reservationDepositPercent: 25,
        isOrganic: true,
      },
    });
    assert.equal(preRes.status, 201);
    const crop = preRes.data.data.product;
    assert.equal(crop.listingType, 'pre_harvest');
    assert.equal(crop.reservationDepositPercent, 25);
    assert.equal(crop.reservedStock, 0);

    // Reject delivery scheduled earlier than expectedHarvestDate while crop is scheduled
    const earlyOrder = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: crop._id, quantity: 4 }],
        deliveryAddress: {
          street: '10 Park Lane',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002002',
        },
        deliverySlot: { date: tooEarlyISO, timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'razorpay',
        reservationPaymentMode: 'deposit',
      },
    });
    assert.equal(earlyOrder.status, 400);

    // Valid reservation for 8 dozens with 25% deposit: contract = 8 * 500 = 4000, deposit = 1000
    const reserveRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: crop._id, quantity: 8 }],
        deliveryAddress: {
          street: '10 Park Lane',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002002',
        },
        deliverySlot: { date: futureHarvestISO, timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'razorpay',
        reservationPaymentMode: 'deposit',
      },
    });
    assert.equal(reserveRes.status, 201);
    const resOrder = reserveRes.data.data.orders[0];
    assert.equal(resOrder.orderType, 'pre_harvest');
    assert.equal(resOrder.isPreHarvestReservation, true);
    assert.equal(resOrder.totals.itemsTotal, 4000);
    assert.equal(resOrder.totals.grandTotal, 1000);
    assert.equal(resOrder.paymentPlan.mode, 'deposit');
    assert.equal(resOrder.paymentPlan.amountDueNow, 1000);
    assert.equal(resOrder.paymentPlan.remainingBalanceOnHarvest, 3000);
    assert.equal(resOrder.totals.platformCommissionAmount, 50); // 5% of 1000 deposit
    assert.equal(resOrder.totals.farmerPayoutAmount, 950);

    // Verify atomic stock & reservedStock update
    const updatedCrop = await Product.findById(crop._id).lean();
    assert.equal(updatedCrop.availableStock, 12);
    assert.equal(updatedCrop.reservedStock, 8);

    // Razorpay Test Mode creates payment order matching exact 1000 deposit (100000 paise)
    setRazorpayClientFactory(() => ({
      orders: {
        async create(opts) {
          return { id: `order_pre_${opts.amount}`, amount: opts.amount, currency: 'INR' };
        },
      },
    }));
    const payOrderRes = await request('/api/payments/create-order', {
      method: 'POST',
      token: buyerToken,
      body: { orderIds: [resOrder._id] },
    });
    assert.equal(payOrderRes.status, 200);
    assert.equal(payOrderRes.data.data.amountPaise, 100000);

    const payId = 'pay_pre_deposit_001';
    const sig = computeRazorpaySignature(payOrderRes.data.data.razorpayOrderId, payId);
    const verifyRes = await request('/api/payments/verify', {
      method: 'POST',
      token: buyerToken,
      body: {
        orderIds: [resOrder._id],
        razorpay_order_id: payOrderRes.data.data.razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: sig,
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.data.orders[0].payment.status, 'paid');

    // Prevent over-booking remaining open future capacity (only 12 remaining; requesting 13 fails 409)
    const overbook = await request('/api/orders', {
      method: 'POST',
      token: restToken,
      body: {
        items: [{ productId: crop._id, quantity: 13 }],
        deliveryAddress: {
          street: 'Kitchen Dock',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002003',
        },
        deliverySlot: { date: futureHarvestISO, timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'cod',
      },
    });
    assert.equal(overbook.status, 409);

    // Farmer advances harvestStatus -> notifications dispatched to active reserved buyers
    const harvestAdvance = await request(`/api/products/${crop._id}/harvest-status`, {
      method: 'PATCH',
      token: farmerToken,
      body: { harvestStatus: 'harvesting', note: 'Morning picking started' },
    });
    assert.equal(harvestAdvance.status, 200);
    assert.equal(harvestAdvance.data.data.product.harvestStatus, 'harvesting');

    const harvestNotif = await Notification.findOne({
      orderId: resOrder._id,
      eventType: 'harvest_update',
    }).lean();
    assert.ok(harvestNotif);
    assert.match(harvestNotif.messageBody, /Harvesting Underway/);

    // Buyer filter ?orderType=pre_harvest returns their reservation
    const myReservations = await request('/api/orders/my?orderType=pre_harvest', {
      token: buyerToken,
    });
    assert.equal(myReservations.status, 200);
    assert.equal(myReservations.data.data.orders.length, 1);

    // Second reservation followed by cancellation rolls back reservedStock atomically
    const restBook = await request('/api/orders', {
      method: 'POST',
      token: restToken,
      body: {
        items: [{ productId: crop._id, quantity: 5 }],
        deliveryAddress: {
          street: 'Kitchen Dock',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002003',
        },
        deliverySlot: { date: futureHarvestISO, timeSlot: '11:00 AM - 02:00 PM' },
        paymentMethod: 'cod',
      },
    });
    assert.equal(restBook.status, 201);
    assert.equal((await Product.findById(crop._id).lean()).reservedStock, 13);

    const cancelRest = await request(
      `/api/orders/${restBook.data.data.orders[0]._id}/status`,
      {
        method: 'PATCH',
        token: restToken,
        body: { status: 'Cancelled' },
      }
    );
    assert.equal(cancelRest.status, 200);
    const cropAfterCancel = await Product.findById(crop._id).lean();
    assert.equal(cropAfterCancel.reservedStock, 8);
    assert.equal(cropAfterCancel.availableStock, 12);
  });

  it('auto-hides expired flash rescue deals, blocks expired checkout, and aggregates rescuedKg on delivered rescue orders', async () => {
    const { farmerToken, buyerToken, adminToken, farmerId, farmerProfileId } =
      await setupActors();

    // Reject flash rescue without valid reason or with discount >= 100
    const invalidRescue = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        listingType: 'flash_rescue',
        name: 'Bad Rescue',
        category: 'vegetables',
        originalPrice: 100,
        rescueDiscountPercent: 50,
        unit: 'kg',
        availableStock: 10,
        rescueReason: 'unknown_reason',
      },
    });
    assert.equal(invalidRescue.status, 400);

    // Create active Flash Rescue deal (original 80, 50% off => pricePerUnit 40)
    const activeRescueRes = await request('/api/products', {
      method: 'POST',
      token: farmerToken,
      body: {
        listingType: 'flash_rescue',
        name: 'Imperfect Vine Tomatoes',
        category: 'vegetables',
        originalPrice: 80,
        rescueDiscountPercent: 50,
        rescueReason: 'imperfect_shape',
        rescueDurationHours: 12,
        unit: 'kg',
        availableStock: 30,
        minOrderQty: 2,
        harvestDate: new Date().toISOString().split('T')[0],
      },
    });
    assert.equal(activeRescueRes.status, 201);
    const activeRescue = activeRescueRes.data.data.product;
    assert.equal(activeRescue.pricePerUnit, 40);
    assert.equal(activeRescue.originalPrice, 80);

    // Create already-expired Flash Rescue deal directly in DB
    const expiredRescue = await Product.create({
      farmerId,
      farmerProfileId,
      name: 'Expired Surplus Plums',
      category: 'fruits',
      listingType: 'flash_rescue',
      originalPrice: 120,
      rescueDiscountPercent: 50,
      pricePerUnit: 60,
      rescueReason: 'near_expiry',
      rescueExpiresAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      unit: 'kg',
      availableStock: 20,
      minOrderQty: 1,
      harvestDate: new Date(),
    });

    // Public Marketplace ?listingType=flash_rescue auto-hides expired listing
    const marketRescue = await request('/api/products?listingType=flash_rescue');
    assert.equal(marketRescue.status, 200);
    assert.equal(marketRescue.data.data.products.length, 1);
    assert.equal(marketRescue.data.data.products[0]._id, activeRescue._id);

    // Product detail marks expired rescue listing with isExpired: true
    const expiredDetail = await request(`/api/products/${expiredRescue._id}`);
    assert.equal(expiredDetail.status, 200);
    assert.equal(expiredDetail.data.data.product.isExpired, true);

    const deliveryDateISO = new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    // Checkout rejects ordering expired flash rescue deal
    const blockedExpiredOrder = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: expiredRescue._id, quantity: 3 }],
        deliveryAddress: {
          street: '20 Rescue Ave',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002002',
        },
        deliverySlot: { date: deliveryDateISO, timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'cod',
      },
    });
    assert.equal(blockedExpiredOrder.status, 400);
    assert.match(blockedExpiredOrder.data.message, /expired/i);

    // Order active flash rescue deal for 14 kg -> rescuedKg recorded
    const rescueOrderRes = await request('/api/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        items: [{ productId: activeRescue._id, quantity: 14 }],
        deliveryAddress: {
          street: '20 Rescue Ave',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          phone: '+919800002002',
        },
        deliverySlot: { date: deliveryDateISO, timeSlot: '07:00 AM - 10:00 AM' },
        paymentMethod: 'cod',
      },
    });
    assert.equal(rescueOrderRes.status, 201);
    const rescueOrder = rescueOrderRes.data.data.orders[0];
    assert.equal(rescueOrder.orderType, 'flash_rescue');
    assert.equal(rescueOrder.rescuedKg, 14);

    // Impact stats before Delivered = 0 kg rescued, 1 active flash deal
    const beforeImpact = await request('/api/products/impact/rescue-stats');
    assert.equal(beforeImpact.status, 200);
    assert.equal(beforeImpact.data.data.rescuedKg, 0);
    assert.equal(beforeImpact.data.data.activeFlashDealsCount, 1);

    // Deliver rescue order -> impact stats and Admin overview aggregate rescuedKg = 14
    for (const nextStatus of ['Confirmed', 'Packed', 'Out for Delivery', 'Delivered']) {
      const step = await request(`/api/orders/${rescueOrder._id}/status`, {
        method: 'PATCH',
        token: farmerToken,
        body: { status: nextStatus },
      });
      assert.equal(step.status, 200);
    }

    const afterImpact = await request('/api/products/impact/rescue-stats');
    assert.equal(afterImpact.status, 200);
    assert.equal(afterImpact.data.data.rescuedKg, 14);
    assert.equal(afterImpact.data.data.rescueOrdersDelivered, 1);

    const adminOverview = await request('/api/admin/overview', { token: adminToken });
    assert.equal(adminOverview.status, 200);
    assert.equal(adminOverview.data.data.impact.rescuedKg, 14);
    assert.equal(adminOverview.data.data.impact.rescueOrdersDelivered, 1);
  });
});
