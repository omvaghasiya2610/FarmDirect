import {
  BulkRequest,
  FarmerProfile,
  Notification,
  Order,
  Product,
  Review,
  User,
} from '../models/index.js';

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const daysFromNow = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};

const monthsAgo = (m, day = 12) => {
  const d = new Date();
  d.setMonth(d.getMonth() - m);
  d.setDate(day);
  return d;
};

/**
 * Seeds sample Admin, Farmers, Customers, Restaurants, Products, Orders,
 * BulkRequests, Reviews, and Notifications.
 * @param {object} options
 * @param {boolean} options.clearExisting - Whether to wipe collections before seeding
 */
export async function seedDatabase({ clearExisting = false } = {}) {
  if (clearExisting) {
    await Promise.all([
      User.deleteMany({}),
      FarmerProfile.deleteMany({}),
      Product.deleteMany({}),
      Order.deleteMany({}),
      BulkRequest.deleteMany({}),
      Review.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  } else {
    const existingCount = await User.countDocuments();
    if (existingCount > 0) {
      return { skipped: true, reason: 'Database already contains records' };
    }
  }

  // 1. Create Users (User pre-save hook hashes passwords with bcrypt)
  const admin = await User.create({
    name: 'Priya Sharma',
    email: 'admin@farmdirect.in',
    password: 'Admin@123',
    phone: '+919800000001',
    role: 'admin',
    address: {
      street: '14 Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    },
  });

  const farmer1User = await User.create({
    name: 'Ramesh Patel',
    email: 'ramesh@farmdirect.in',
    password: 'Farmer@123',
    phone: '+919811110001',
    role: 'farmer',
    address: {
      street: 'Plot 7, Sinnar Road',
      city: 'Nashik',
      state: 'Maharashtra',
      pincode: '422011',
    },
  });

  const farmer2User = await User.create({
    name: 'Lakshmi Devi',
    email: 'lakshmi@farmdirect.in',
    password: 'Farmer@123',
    phone: '+919811110002',
    role: 'farmer',
    address: {
      street: 'Mulshi Valley Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '412108',
    },
  });

  const farmer3User = await User.create({
    name: 'Sukhbir Singh',
    email: 'sukhbir@farmdirect.in',
    password: 'Farmer@123',
    phone: '+919811110003',
    role: 'farmer',
    address: {
      street: 'Village Jagraon',
      city: 'Ludhiana',
      state: 'Punjab',
      pincode: '142026',
    },
  });

  const customer1 = await User.create({
    name: 'Asha Rao',
    email: 'asha@farmdirect.in',
    password: 'Customer@123',
    phone: '+919822220001',
    role: 'customer',
    address: {
      street: '204 Kothrud Residency',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411038',
    },
  });

  const customer2 = await User.create({
    name: 'Rohan Mehta',
    email: 'rohan@farmdirect.in',
    password: 'Customer@123',
    phone: '+919822220002',
    role: 'customer',
    address: {
      street: '18 Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
    },
  });

  const restaurant1 = await User.create({
    name: 'Chef Vikram Nair',
    email: 'chef@farmdirect.in',
    password: 'Restaurant@123',
    phone: '+919833330001',
    role: 'restaurant',
    businessName: 'Harvest Bistro Kitchen',
    address: {
      street: '45 Koregaon Park Lane 7',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
    },
  });

  // 2. Farmer Profiles (2 approved, 1 pending for Admin review)
  const fp1 = await FarmerProfile.create({
    userId: farmer1User._id,
    farmName: 'Green Valley Organic Farm',
    bio: 'Third-generation family farm cultivating pesticide-free tomatoes, leafy greens, and heirloom onions in Nashik.',
    location: {
      address: 'Plot 7, Sinnar Road',
      district: 'Nashik',
      state: 'Maharashtra',
      pincode: '422011',
      coordinates: { lat: 19.9975, lng: 73.7898 },
    },
    farmSizeAcres: 14,
    certifications: ['NPOP Organic Certified', 'Zero-Residue'],
    isApproved: true,
    approvalStatus: 'approved',
    approvedBy: admin._id,
    approvedAt: daysAgo(45),
    rating: 4.8,
    totalReviews: 2,
    totalEarnings: 4237,
  });

  const fp2 = await FarmerProfile.create({
    userId: farmer2User._id,
    farmName: 'Sahyadri Orchard & Grains',
    bio: 'Hillside orchards and traditional grain plots nestled in the Western Ghats near Mulshi.',
    location: {
      address: 'Mulshi Valley Road',
      district: 'Pune',
      state: 'Maharashtra',
      pincode: '412108',
      coordinates: { lat: 18.5204, lng: 73.8567 },
    },
    farmSizeAcres: 9.5,
    certifications: ['GI Tagged Alphonso', 'Natural Farming'],
    isApproved: true,
    approvalStatus: 'approved',
    approvedBy: admin._id,
    approvedAt: daysAgo(30),
    rating: 4.9,
    totalReviews: 1,
    totalEarnings: 2736,
  });

  const fp3 = await FarmerProfile.create({
    userId: farmer3User._id,
    farmName: 'Golden Harvest Fields',
    bio: 'Specializing in aged Basmati rice and Sharbati wheat directly from Punjab.',
    location: {
      address: 'Village Jagraon',
      district: 'Ludhiana',
      state: 'Punjab',
      pincode: '142026',
      coordinates: { lat: 30.901, lng: 75.8573 },
    },
    farmSizeAcres: 22,
    certifications: ['FPO Verified'],
    isApproved: false,
    approvalStatus: 'pending',
  });

  // 3. Products across categories (includes low-stock items for dashboard alerts)
  const products = await Product.insertMany([
    {
      farmerId: farmer1User._id,
      farmerProfileId: fp1._id,
      name: 'Organic Roma Tomatoes',
      category: 'vegetables',
      pricePerUnit: 45,
      unit: 'kg',
      availableStock: 180,
      minOrderQty: 2,
      images: [
        'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(0),
      isOrganic: true,
      description: 'Vine-ripened, firm, juicy Roma tomatoes harvested at dawn.',
      bulkDiscounts: [
        { minQty: 50, discountPercent: 5 },
        { minQty: 100, discountPercent: 12 },
      ],
      rating: 4.9,
      totalReviews: 1,
      totalSold: 120,
    },
    {
      farmerId: farmer1User._id,
      farmerProfileId: fp1._id,
      name: 'Fresh Baby Spinach',
      category: 'vegetables',
      pricePerUnit: 36,
      unit: 'kg',
      availableStock: 11, // Low-stock alert!
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(0),
      isOrganic: true,
      description: 'Tender, triple-washed organic spinach leaves.',
      bulkDiscounts: [{ minQty: 25, discountPercent: 8 }],
      rating: 4.7,
      totalReviews: 1,
      totalSold: 64,
    },
    {
      farmerId: farmer1User._id,
      farmerProfileId: fp1._id,
      name: 'Nashik Red Onions',
      category: 'vegetables',
      pricePerUnit: 38,
      unit: 'kg',
      availableStock: 420,
      minOrderQty: 5,
      images: [
        'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(2),
      isOrganic: false,
      description: 'Cured crimson onions with crisp pungency and long shelf life.',
      bulkDiscounts: [
        { minQty: 50, discountPercent: 6 },
        { minQty: 150, discountPercent: 12 },
      ],
      totalSold: 250,
    },
    {
      farmerId: farmer2User._id,
      farmerProfileId: fp2._id,
      name: 'Ratnagiri Alphonso Mangoes',
      category: 'fruits',
      pricePerUnit: 520,
      unit: 'dozen',
      availableStock: 48,
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(1),
      isOrganic: true,
      description: 'Naturally hay-ripened Alphonso mangoes with rich saffron aroma.',
      bulkDiscounts: [{ minQty: 10, discountPercent: 8 }],
      rating: 4.9,
      totalReviews: 1,
      totalSold: 34,
    },
    {
      farmerId: farmer2User._id,
      farmerProfileId: fp2._id,
      name: 'Mahabaleshwar Strawberries',
      category: 'fruits',
      pricePerUnit: 180,
      unit: 'kg',
      availableStock: 8, // Low-stock alert!
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(0),
      isOrganic: true,
      description: 'Handpicked sweet berries packed in ventilated punnets.',
      bulkDiscounts: [{ minQty: 20, discountPercent: 10 }],
      totalSold: 42,
    },
    {
      farmerId: farmer2User._id,
      farmerProfileId: fp2._id,
      name: 'Organic Finger Millet (Ragi)',
      category: 'grains',
      pricePerUnit: 74,
      unit: 'kg',
      availableStock: 160,
      minOrderQty: 2,
      images: [
        'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(5),
      isOrganic: true,
      description: 'Stone-cleaned rainfed finger millet rich in calcium and fiber.',
      bulkDiscounts: [{ minQty: 50, discountPercent: 7 }],
      totalSold: 85,
    },
    {
      farmerId: farmer3User._id,
      farmerProfileId: fp3._id,
      name: 'Aged Himalayan Basmati Rice',
      category: 'grains',
      pricePerUnit: 98,
      unit: 'kg',
      availableStock: 350,
      minOrderQty: 5,
      images: [
        'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(10),
      isOrganic: false,
      description: 'Extra-long slender aromatic grains aged 12 months.',
      bulkDiscounts: [
        { minQty: 50, discountPercent: 6 },
        { minQty: 200, discountPercent: 14 },
      ],
      totalSold: 100,
    },
    {
      farmerId: farmer3User._id,
      farmerProfileId: fp3._id,
      name: 'Sharbati Whole Wheat',
      category: 'grains',
      pricePerUnit: 3400,
      unit: 'quintal',
      availableStock: 25,
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(7),
      isOrganic: false,
      description: 'Golden amber wheat ideal for soft rotis and artisan baking.',
      bulkDiscounts: [{ minQty: 5, discountPercent: 5 }],
      totalSold: 8,
    },
    {
      farmerId: farmer2User._id,
      farmerProfileId: fp2._id,
      name: 'Pre-Harvest Estate Alphonso Crate',
      category: 'fruits',
      listingType: 'pre_harvest',
      expectedHarvestDate: daysFromNow(14),
      reservationDepositPercent: 30,
      reservedStock: 12,
      harvestStatus: 'scheduled',
      pricePerUnit: 480,
      unit: 'dozen',
      availableStock: 40,
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysFromNow(14),
      isOrganic: true,
      description:
        'Book upcoming Devgad-grade Alphonso harvest early at a locked-in rate with 30% deposit.',
      bulkDiscounts: [{ minQty: 10, discountPercent: 6 }],
    },
    {
      farmerId: farmer1User._id,
      farmerProfileId: fp1._id,
      name: 'Pre-Harvest Early Baby Carrots',
      category: 'vegetables',
      listingType: 'pre_harvest',
      expectedHarvestDate: daysFromNow(8),
      reservationDepositPercent: 25,
      reservedStock: 15,
      harvestStatus: 'harvesting',
      pricePerUnit: 52,
      unit: 'kg',
      availableStock: 65,
      minOrderQty: 2,
      images: [
        'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysFromNow(8),
      isOrganic: true,
      description:
        'Tender sweet baby carrots currently nearing harvest. Pay 25% deposit to reserve crate.',
      bulkDiscounts: [{ minQty: 25, discountPercent: 8 }],
    },
    {
      farmerId: farmer1User._id,
      farmerProfileId: fp1._id,
      name: 'Imperfect Heirloom Tomatoes (Flash Rescue)',
      category: 'vegetables',
      listingType: 'flash_rescue',
      originalPrice: 50,
      rescueDiscountPercent: 50,
      pricePerUnit: 25,
      rescueExpiresAt: new Date(Date.now() + 30 * 60 * 60 * 1000),
      rescueReason: 'imperfect_shape',
      unit: 'kg',
      availableStock: 45,
      minOrderQty: 2,
      images: [
        'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(0),
      isOrganic: true,
      description:
        'Slightly misshapen, extra-ripe vine tomatoes — identical sweet taste, ideal for sauces & purees.',
      totalSold: 30,
    },
    {
      farmerId: farmer2User._id,
      farmerProfileId: fp2._id,
      name: 'Surplus Orchard Bananas (Flash Rescue)',
      category: 'fruits',
      listingType: 'flash_rescue',
      originalPrice: 60,
      rescueDiscountPercent: 45,
      pricePerUnit: 33,
      rescueExpiresAt: new Date(Date.now() + 18 * 60 * 60 * 1000),
      rescueReason: 'surplus_harvest',
      unit: 'dozen',
      availableStock: 28,
      minOrderQty: 1,
      images: [
        'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=800&q=80',
      ],
      harvestDate: daysAgo(0),
      isOrganic: false,
      description:
        'Fresh surplus harvest ripe bunch rescued directly from the orchard packhouse before spoilage.',
      totalSold: 15,
    },
  ]);

  const [roma, spinach, onions, mangoes, strawberries, ragi] = products;

  // 4. Sample Orders across historical months + active scheduled deliveries
  const order1 = await Order.create({
    orderNumber: 'FD-20260912-A1B2C3',
    customerId: customer1._id,
    farmerId: farmer1User._id,
    customerRole: 'customer',
    items: [
      {
        productId: roma._id,
        name: roma.name,
        category: roma.category,
        pricePerUnit: 45,
        unit: roma.unit,
        quantity: 20,
        discountPercent: 0,
        subtotal: 900,
        image: roma.images[0],
      },
      {
        productId: spinach._id,
        name: spinach.name,
        category: spinach.category,
        pricePerUnit: 36,
        unit: spinach.unit,
        quantity: 10,
        discountPercent: 0,
        subtotal: 360,
        image: spinach.images[0],
      },
    ],
    deliveryAddress: {
      street: customer1.address.street,
      city: customer1.address.city,
      state: customer1.address.state,
      pincode: customer1.address.pincode,
      phone: customer1.phone,
    },
    deliverySlot: {
      date: monthsAgo(2, 14),
      timeSlot: '07:00 AM - 10:00 AM',
    },
    totals: {
      itemsTotal: 1260,
      discountTotal: 0,
      deliveryFee: 0,
      platformCommissionPercent: 5,
      platformCommissionAmount: 63,
      farmerPayoutAmount: 1197,
      grandTotal: 1260,
    },
    payment: {
      method: 'razorpay',
      status: 'paid',
      razorpayOrderId: 'order_seed_001',
      razorpayPaymentId: 'pay_seed_001',
      paidAt: monthsAgo(2, 12),
    },
    status: 'Delivered',
    statusHistory: [
      { status: 'Placed', timestamp: monthsAgo(2, 12), note: 'Order placed' },
      { status: 'Delivered', timestamp: monthsAgo(2, 14), note: 'Delivered to customer' },
    ],
    createdAt: monthsAgo(2, 12),
    updatedAt: monthsAgo(2, 14),
  });

  await Order.create({
    orderNumber: 'FD-20261015-D4E5F6',
    customerId: restaurant1._id,
    farmerId: farmer1User._id,
    customerRole: 'restaurant',
    items: [
      {
        productId: onions._id,
        name: onions.name,
        category: onions.category,
        pricePerUnit: 38,
        unit: onions.unit,
        quantity: 100,
        discountPercent: 6,
        subtotal: 3572,
        image: onions.images[0],
      },
    ],
    deliveryAddress: {
      street: restaurant1.address.street,
      city: restaurant1.address.city,
      state: restaurant1.address.state,
      pincode: restaurant1.address.pincode,
      phone: restaurant1.phone,
    },
    deliverySlot: {
      date: monthsAgo(1, 16),
      timeSlot: '07:00 AM - 10:00 AM',
    },
    totals: {
      itemsTotal: 3800,
      discountTotal: 228,
      deliveryFee: 0,
      platformCommissionPercent: 5,
      platformCommissionAmount: 178.6,
      farmerPayoutAmount: 3393.4,
      grandTotal: 3572,
    },
    payment: {
      method: 'cod',
      status: 'paid',
      paidAt: monthsAgo(1, 16),
    },
    status: 'Delivered',
    isBulkOrder: true,
    orderType: 'flash_rescue',
    rescuedKg: 100,
    statusHistory: [
      { status: 'Placed', timestamp: monthsAgo(1, 15), note: 'Bulk kitchen order' },
      { status: 'Delivered', timestamp: monthsAgo(1, 16), note: 'Received at kitchen dock' },
    ],
    createdAt: monthsAgo(1, 15),
    updatedAt: monthsAgo(1, 16),
  });

  const order3 = await Order.create({
    orderNumber: 'FD-20261110-G7H8J9',
    customerId: customer2._id,
    farmerId: farmer2User._id,
    customerRole: 'customer',
    items: [
      {
        productId: mangoes._id,
        name: mangoes.name,
        category: mangoes.category,
        pricePerUnit: 520,
        unit: mangoes.unit,
        quantity: 4,
        discountPercent: 0,
        subtotal: 2080,
        image: mangoes.images[0],
      },
      {
        productId: ragi._id,
        name: ragi.name,
        category: ragi.category,
        pricePerUnit: 74,
        unit: ragi.unit,
        quantity: 10,
        discountPercent: 0,
        subtotal: 740,
        image: ragi.images[0],
      },
    ],
    deliveryAddress: {
      street: customer2.address.street,
      city: customer2.address.city,
      state: customer2.address.state,
      pincode: customer2.address.pincode,
      phone: customer2.phone,
    },
    deliverySlot: {
      date: daysAgo(2),
      timeSlot: '11:00 AM - 02:00 PM',
    },
    totals: {
      itemsTotal: 2820,
      discountTotal: 0,
      deliveryFee: 0,
      platformCommissionPercent: 5,
      platformCommissionAmount: 141,
      farmerPayoutAmount: 2679,
      grandTotal: 2820,
    },
    payment: {
      method: 'razorpay',
      status: 'paid',
      razorpayOrderId: 'order_seed_003',
      razorpayPaymentId: 'pay_seed_003',
      paidAt: daysAgo(3),
    },
    status: 'Delivered',
    statusHistory: [
      { status: 'Placed', timestamp: daysAgo(3), note: 'Prepaid online' },
      { status: 'Delivered', timestamp: daysAgo(2), note: 'Delivered safely' },
    ],
  });

  const activeOrder = await Order.create({
    orderNumber: 'FD-20261126-K1L2M3',
    customerId: customer1._id,
    farmerId: farmer1User._id,
    customerRole: 'customer',
    items: [
      {
        productId: roma._id,
        name: roma.name,
        category: roma.category,
        pricePerUnit: 45,
        unit: roma.unit,
        quantity: 12,
        discountPercent: 0,
        subtotal: 540,
        image: roma.images[0],
      },
    ],
    deliveryAddress: {
      street: customer1.address.street,
      city: customer1.address.city,
      state: customer1.address.state,
      pincode: customer1.address.pincode,
      phone: customer1.phone,
    },
    deliverySlot: {
      date: daysFromNow(1),
      timeSlot: '07:00 AM - 10:00 AM',
    },
    totals: {
      itemsTotal: 540,
      discountTotal: 0,
      deliveryFee: 0,
      platformCommissionPercent: 5,
      platformCommissionAmount: 27,
      farmerPayoutAmount: 513,
      grandTotal: 540,
    },
    payment: {
      method: 'cod',
      status: 'pending',
    },
    status: 'Confirmed',
    statusHistory: [
      { status: 'Placed', timestamp: daysAgo(0), note: 'Order placed via COD' },
      { status: 'Confirmed', timestamp: daysAgo(0), note: 'Farmer confirmed harvest' },
    ],
  });

  await Order.create({
    orderNumber: 'FD-20261126-P4Q5R6',
    customerId: restaurant1._id,
    farmerId: farmer2User._id,
    customerRole: 'restaurant',
    items: [
      {
        productId: strawberries._id,
        name: strawberries.name,
        category: strawberries.category,
        pricePerUnit: 180,
        unit: strawberries.unit,
        quantity: 6,
        discountPercent: 0,
        subtotal: 1080,
        image: strawberries.images[0],
      },
    ],
    deliveryAddress: {
      street: restaurant1.address.street,
      city: restaurant1.address.city,
      state: restaurant1.address.state,
      pincode: restaurant1.address.pincode,
      phone: restaurant1.phone,
    },
    deliverySlot: {
      date: daysFromNow(1),
      timeSlot: '04:00 PM - 07:00 PM',
    },
    totals: {
      itemsTotal: 1080,
      discountTotal: 0,
      deliveryFee: 0,
      platformCommissionPercent: 5,
      platformCommissionAmount: 54,
      farmerPayoutAmount: 1026,
      grandTotal: 1080,
    },
    payment: {
      method: 'razorpay',
      status: 'paid',
      razorpayOrderId: 'order_seed_005',
      razorpayPaymentId: 'pay_seed_005',
      paidAt: daysAgo(0),
    },
    status: 'Placed',
    isBulkOrder: true,
    statusHistory: [
      { status: 'Placed', timestamp: daysAgo(0), note: 'Paid online via Razorpay' },
    ],
  });

  // 5. Sample Bulk Requests (pending + countered)
  await BulkRequest.create([
    {
      buyerId: restaurant1._id,
      farmerId: farmer1User._id,
      productId: roma._id,
      quantity: 120,
      unit: 'kg',
      proposedPricePerUnit: 38,
      requiredDeliveryDate: daysFromNow(4),
      deliveryTimeSlot: '07:00 AM - 10:00 AM',
      recurring: 'weekly',
      deliveryAddress: restaurant1.address,
      notes: 'Weekly Monday morning crate delivery for sauces & prep.',
      status: 'pending',
      statusHistory: [
        {
          status: 'pending',
          actorRole: 'restaurant',
          pricePerUnit: 38,
          note: 'Requested weekly 120kg supply',
        },
      ],
    },
    {
      buyerId: restaurant1._id,
      farmerId: farmer2User._id,
      productId: ragi._id,
      quantity: 60,
      unit: 'kg',
      proposedPricePerUnit: 62,
      counterPricePerUnit: 66,
      requiredDeliveryDate: daysFromNow(6),
      deliveryTimeSlot: '11:00 AM - 02:00 PM',
      recurring: 'monthly',
      deliveryAddress: restaurant1.address,
      notes: 'Cleaned 20kg jute sacks preferred.',
      farmerNotes: 'Can offer ₹66/kg with double-cleaned export grade packing.',
      status: 'countered',
      statusHistory: [
        {
          status: 'pending',
          actorRole: 'restaurant',
          pricePerUnit: 62,
          note: 'Initial bulk request',
        },
        {
          status: 'countered',
          actorRole: 'farmer',
          pricePerUnit: 66,
          note: 'Offered ₹66/kg with jute sacks',
        },
      ],
    },
  ]);

  // 6. Sample Reviews
  await Review.create([
    {
      orderId: order1._id,
      productId: roma._id,
      customerId: customer1._id,
      farmerId: farmer1User._id,
      rating: 5,
      comment: 'Picked the same morning — sweet, firm, zero bruising!',
    },
    {
      orderId: order1._id,
      productId: spinach._id,
      customerId: customer1._id,
      farmerId: farmer1User._id,
      rating: 5,
      comment: 'Crisp organic spinach leaves that lasted a whole week.',
    },
    {
      orderId: order3._id,
      productId: mangoes._id,
      customerId: customer2._id,
      farmerId: farmer2User._id,
      rating: 5,
      comment: 'Authentic Ratnagiri Alphonso aroma. Worth every rupee!',
    },
  ]);

  // 7. Sample WhatsApp Notification Logs
  await Notification.create([
    {
      recipientId: customer1._id,
      orderId: activeOrder._id,
      phone: customer1.phone,
      channel: 'whatsapp',
      eventType: 'order_placed',
      templateName: 'customer_order_placed',
      messageBody: `🌱 FarmDirect Order Confirmed: ${activeOrder.orderNumber} (₹540.00 COD)`,
      status: 'sent',
      providerMessageId: 'SM_seed_cust_1',
      lastAttemptAt: daysAgo(0),
    },
    {
      recipientId: farmer1User._id,
      orderId: activeOrder._id,
      phone: farmer1User.phone,
      channel: 'whatsapp',
      eventType: 'order_placed',
      templateName: 'farmer_new_order',
      messageBody: `🚜 New FarmDirect Order Alert: ${activeOrder.orderNumber} — 12 kg Organic Roma Tomatoes`,
      status: 'sent',
      providerMessageId: 'SM_seed_farm_1',
      lastAttemptAt: daysAgo(0),
    },
  ]);

  return {
    skipped: false,
    counts: {
      users: 7,
      farmers: 3,
      products: products.length,
      orders: 5,
      bulkRequests: 2,
      reviews: 3,
    },
  };
}
