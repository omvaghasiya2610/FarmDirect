import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const USER_ROLES = ['customer', 'farmer', 'restaurant', 'admin'];

const savedAddressSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: 'Home', maxlength: [40, 'Label cannot exceed 40 characters'] },
    street: { type: String, required: [true, 'Street address is required'], trim: true, maxlength: 200 },
    city: { type: String, required: [true, 'City is required'], trim: true, maxlength: 100 },
    state: { type: String, required: [true, 'State is required'], trim: true, maxlength: 100 },
    pincode: { type: String, required: [true, 'Pincode is required'], trim: true, maxlength: 12 },
    landmark: { type: String, trim: true, default: '', maxlength: 120 },
    phone: { type: String, trim: true, default: '', maxlength: 18 },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const addressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '' },
    coordinates: {
      lat: { type: Number },
      lng: { type: Number },
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\S+@\S+\.\S+$/,
        'Please provide a valid email address',
      ],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required for order & WhatsApp updates'],
      trim: true,
    },
    role: {
      type: String,
      enum: {
        values: USER_ROLES,
        message: 'Role must be customer, farmer, restaurant, or admin',
      },
      default: 'customer',
    },
    businessName: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: addressSchema,
      default: () => ({}),
    },
    savedAddresses: {
      type: [savedAddressSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    whatsappSandboxJoined: {
      type: Boolean,
      default: false,
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'gu', 'hi'],
      default: 'en',
    },
    isSignedIn: {
      type: Boolean,
      default: false,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastActiveAt: {
      type: Date,
      default: null,
    },
    loginCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving if modified
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare candidate password against stored hash
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Strip sensitive fields when serializing
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.__v;
  return obj;
};

const User = mongoose.model('User', userSchema);
export default User;
