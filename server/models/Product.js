import mongoose from 'mongoose';

export const PRODUCT_CATEGORIES = ['vegetables', 'fruits', 'grains'];
export const PRODUCT_UNITS = ['kg', 'quintal', 'dozen'];
export const LISTING_TYPES = ['ready', 'pre_harvest', 'flash_rescue'];
export const HARVEST_STATUSES = ['scheduled', 'harvesting', 'ready_to_ship'];
export const RESCUE_REASONS = ['imperfect_shape', 'surplus_harvest', 'near_expiry'];

const bulkDiscountTierSchema = new mongoose.Schema(
  {
    minQty: {
      type: Number,
      required: true,
      min: [1, 'Minimum quantity for bulk tier must be at least 1'],
    },
    discountPercent: {
      type: Number,
      required: true,
      min: [1, 'Discount percent must be at least 1%'],
      max: [90, 'Discount percent cannot exceed 90%'],
    },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    farmerProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FarmerProfile',
      required: true,
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [120, 'Product name cannot exceed 120 characters'],
    },
    category: {
      type: String,
      required: [true, 'Product category is required'],
      enum: {
        values: PRODUCT_CATEGORIES,
        message: 'Category must be vegetables, fruits, or grains',
      },
      index: true,
    },
    pricePerUnit: {
      type: Number,
      required: [true, 'Price per unit is required'],
      min: [0.01, 'Price must be greater than 0'],
    },
    unit: {
      type: String,
      required: [true, 'Unit is required'],
      enum: {
        values: PRODUCT_UNITS,
        message: 'Unit must be kg, quintal, or dozen',
      },
    },
    availableStock: {
      type: Number,
      required: [true, 'Available stock is required'],
      min: [0, 'Available stock cannot be negative'],
    },
    minOrderQty: {
      type: Number,
      default: 1,
      min: [1, 'Minimum order quantity must be at least 1'],
    },
    images: {
      type: [String],
      default: [],
    },
    harvestDate: {
      type: Date,
      required: [true, 'Harvest date is required'],
    },
    isOrganic: {
      type: Boolean,
      default: false,
      index: true,
    },
    listingType: {
      type: String,
      enum: {
        values: LISTING_TYPES,
        message: 'Listing type must be ready, pre_harvest, or flash_rescue',
      },
      default: 'ready',
      index: true,
    },
    expectedHarvestDate: {
      type: Date,
      default: null,
    },
    reservationDepositPercent: {
      type: Number,
      default: 25,
      min: [10, 'Reservation deposit must be at least 10%'],
      max: [100, 'Reservation deposit cannot exceed 100%'],
    },
    reservedStock: {
      type: Number,
      default: 0,
      min: [0, 'Reserved stock cannot be negative'],
    },
    harvestStatus: {
      type: String,
      enum: {
        values: HARVEST_STATUSES,
        message: 'Harvest status must be scheduled, harvesting, or ready_to_ship',
      },
      default: 'scheduled',
    },
    originalPrice: {
      type: Number,
      default: null,
      min: [0, 'Original price cannot be negative'],
    },
    rescueDiscountPercent: {
      type: Number,
      default: 0,
      min: [0, 'Rescue discount cannot be negative'],
      max: [90, 'Rescue discount cannot exceed 90%'],
    },
    rescueExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    rescueReason: {
      type: String,
      enum: {
        values: [...RESCUE_REASONS, ''],
        message: 'Rescue reason must be imperfect_shape, surplus_harvest, or near_expiry',
      },
      default: '',
    },
    isRescueExpired: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
      default: '',
    },
    bulkDiscounts: {
      type: [bulkDiscountTierSchema],
      default: [],
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalReviews: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalSold: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ category: 1, isOrganic: 1, pricePerUnit: 1 });

const Product = mongoose.model('Product', productSchema);
export default Product;
