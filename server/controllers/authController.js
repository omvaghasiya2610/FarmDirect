import jwt from 'jsonwebtoken';
import { User, FarmerProfile } from '../models/index.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/responseHandler.js';

const signToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};

/**
 * @desc    Register a new user (customer, farmer, or restaurant)
 * @route   POST /api/auth/register
 * @access  Public
 * @note    Self-registration as 'admin' is disallowed; admins are seeded or created by existing admins.
 */
export const register = asyncHandler(async (req, res, next) => {
  const {
    name,
    email,
    password,
    phone,
    role = 'customer',
    businessName,
    address,
    // Farmer-specific fields
    farmName,
    bio,
    location,
    farmSizeAcres,
    certifications,
    bankDetails,
  } = req.body;

  if (role === 'admin') {
    return next(
      new AppError('Self-registration as admin is not permitted.', 403)
    );
  }

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    return next(
      new AppError('An account with this email address already exists.', 409)
    );
  }

  // Validate farmer-specific required profile fields up front
  if (role === 'farmer') {
    if (!farmName || !location?.district || !location?.state) {
      return next(
        new AppError(
          'Farmers must provide farmName, location.district, and location.state.',
          400
        )
      );
    }
  }

  const now = new Date();
  const user = await User.create({
    name,
    email,
    password,
    phone,
    role,
    businessName: role === 'restaurant' ? businessName || name : businessName || '',
    address: address || {},
    isSignedIn: true,
    lastLoginAt: now,
    lastActiveAt: now,
    loginCount: 1,
  });

  let farmerProfile = null;
  if (role === 'farmer') {
    try {
      farmerProfile = await FarmerProfile.create({
        userId: user._id,
        farmName,
        bio: bio || '',
        location: {
          address: location.address || address?.street || '',
          district: location.district,
          state: location.state,
          pincode: location.pincode || address?.pincode || '',
          coordinates: location.coordinates,
        },
        farmSizeAcres: farmSizeAcres ? Number(farmSizeAcres) : 1,
        certifications: Array.isArray(certifications) ? certifications : [],
        bankDetails: bankDetails || {},
        isApproved: false,
        approvalStatus: 'pending',
      });
    } catch (err) {
      // Roll back user creation if farmer profile creation fails
      await User.findByIdAndDelete(user._id);
      return next(err);
    }
  }

  const token = signToken(user);

  return sendSuccess(
    res,
    {
      token,
      user,
      farmerProfile,
    },
    'Account registered successfully',
    201
  );
});

/**
 * @desc    Authenticate user and return JWT
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user) {
    return next(new AppError('Invalid email or password', 401));
  }

  if (!user.isActive) {
    return next(
      new AppError('Your account has been deactivated. Contact support.', 403)
    );
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    return next(new AppError('Invalid email or password', 401));
  }

  const now = new Date();
  const updatedUser = await User.findByIdAndUpdate(
    user._id,
    {
      $set: { isSignedIn: true, lastLoginAt: now, lastActiveAt: now },
      $inc: { loginCount: 1 },
    },
    { new: true }
  );

  let farmerProfile = null;
  if (user.role === 'farmer') {
    farmerProfile = await FarmerProfile.findOne({ userId: user._id });
  }

  const token = signToken(user);

  return sendSuccess(
    res,
    {
      token,
      user: updatedUser.toJSON(),
      farmerProfile,
    },
    'Logged in successfully'
  );
});

/**
 * @desc    Mark user session as signed out for owner activity visibility
 * @route   POST /api/auth/logout
 * @access  Private
 */
export const logout = asyncHandler(async (req, res) => {
  await User.findByIdAndUpdate(req.user._id, {
    $set: { isSignedIn: false },
  });

  return sendSuccess(res, { signedOut: true }, 'Signed out successfully');
});

/**
 * @desc    Get current authenticated user's profile
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(
    res,
    {
      user: req.user,
      farmerProfile: req.farmerProfile || null,
    },
    'Profile fetched successfully'
  );
});

/**
 * @desc    Update current user profile (and farmer profile if farmer)
 * @route   PUT /api/auth/profile
 * @access  Private
 */
export const updateProfile = asyncHandler(async (req, res, next) => {
  const {
    name,
    phone,
    businessName,
    address,
    whatsappSandboxJoined,
    preferredLanguage,
    farmName,
    bio,
    location,
    farmSizeAcres,
    certifications,
    bankDetails,
  } = req.body;

  const userUpdates = {};
  if (name !== undefined) userUpdates.name = name;
  if (phone !== undefined) userUpdates.phone = phone;
  if (businessName !== undefined) userUpdates.businessName = businessName;
  if (address !== undefined) userUpdates.address = address;
  if (whatsappSandboxJoined !== undefined) {
    userUpdates.whatsappSandboxJoined = Boolean(whatsappSandboxJoined);
  }
  if (preferredLanguage !== undefined && ['en', 'gu', 'hi'].includes(preferredLanguage)) {
    userUpdates.preferredLanguage = preferredLanguage;
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user._id,
    { $set: userUpdates },
    { new: true, runValidators: true }
  );

  let updatedFarmerProfile = req.farmerProfile || null;

  if (req.user.role === 'farmer') {
    const farmUpdates = {};
    if (farmName !== undefined) farmUpdates.farmName = farmName;
    if (bio !== undefined) farmUpdates.bio = bio;
    if (location !== undefined) farmUpdates.location = location;
    if (farmSizeAcres !== undefined) farmUpdates.farmSizeAcres = farmSizeAcres;
    if (certifications !== undefined) farmUpdates.certifications = certifications;
    if (bankDetails !== undefined) farmUpdates.bankDetails = bankDetails;

    if (Object.keys(farmUpdates).length > 0) {
      updatedFarmerProfile = await FarmerProfile.findOneAndUpdate(
        { userId: req.user._id },
        { $set: farmUpdates },
        { new: true, runValidators: true }
      );
    }
  }

  return sendSuccess(
    res,
    {
      user: updatedUser,
      farmerProfile: updatedFarmerProfile,
    },
    'Profile updated successfully'
  );
});

const MAX_SAVED_ADDRESSES = 10;

/**
 * @desc    List saved delivery addresses for current customer/restaurant buyer
 * @route   GET /api/auth/addresses
 * @access  Private (Customer, Restaurant)
 */
export const getSavedAddresses = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('savedAddresses');
  return sendSuccess(
    res,
    { savedAddresses: user?.savedAddresses || [] },
    'Saved addresses fetched successfully'
  );
});

/**
 * @desc    Add a new saved delivery address
 * @route   POST /api/auth/addresses
 * @access  Private (Customer, Restaurant)
 */
export const addSavedAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    return next(new AppError('User account not found', 404));
  }

  if ((user.savedAddresses || []).length >= MAX_SAVED_ADDRESSES) {
    return next(
      new AppError(
        `You can save at most ${MAX_SAVED_ADDRESSES} delivery addresses.`,
        400
      )
    );
  }

  const { label, street, city, state, pincode, landmark, phone, isDefault } =
    req.body;

  const makeDefault =
    Boolean(isDefault) || (user.savedAddresses || []).length === 0;

  if (makeDefault) {
    user.savedAddresses.forEach((addr) => {
      addr.isDefault = false;
    });
  }

  user.savedAddresses.push({
    label: label?.trim() || 'Home',
    street: street.trim(),
    city: city.trim(),
    state: state.trim(),
    pincode: pincode.trim(),
    landmark: landmark?.trim() || '',
    phone: phone?.trim() || user.phone || '',
    isDefault: makeDefault,
  });

  await user.save();
  const created = user.savedAddresses[user.savedAddresses.length - 1];

  return sendSuccess(
    res,
    {
      address: created,
      savedAddresses: user.savedAddresses,
    },
    'Delivery address saved successfully',
    201
  );
});

/**
 * @desc    Update an existing saved delivery address
 * @route   PUT /api/auth/addresses/:addressId
 * @access  Private (Customer, Restaurant)
 */
export const updateSavedAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    return next(new AppError('User account not found', 404));
  }

  const target = user.savedAddresses.id(req.params.addressId);
  if (!target) {
    return next(new AppError('Saved address not found', 404));
  }

  const { label, street, city, state, pincode, landmark, phone, isDefault } =
    req.body;

  if (label !== undefined) target.label = label.trim() || 'Home';
  if (street !== undefined) target.street = street.trim();
  if (city !== undefined) target.city = city.trim();
  if (state !== undefined) target.state = state.trim();
  if (pincode !== undefined) target.pincode = pincode.trim();
  if (landmark !== undefined) target.landmark = landmark.trim();
  if (phone !== undefined) target.phone = phone.trim();

  if (isDefault === true) {
    user.savedAddresses.forEach((addr) => {
      addr.isDefault = String(addr._id) === String(target._id);
    });
  }

  await user.save();

  return sendSuccess(
    res,
    {
      address: target,
      savedAddresses: user.savedAddresses,
    },
    'Saved address updated successfully'
  );
});

/**
 * @desc    Delete a saved delivery address
 * @route   DELETE /api/auth/addresses/:addressId
 * @access  Private (Customer, Restaurant)
 */
export const deleteSavedAddress = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    return next(new AppError('User account not found', 404));
  }

  const target = user.savedAddresses.id(req.params.addressId);
  if (!target) {
    return next(new AppError('Saved address not found', 404));
  }

  const wasDefault = target.isDefault;
  target.deleteOne();

  if (wasDefault && user.savedAddresses.length > 0) {
    user.savedAddresses[0].isDefault = true;
  }

  await user.save();

  return sendSuccess(
    res,
    { savedAddresses: user.savedAddresses },
    'Saved address removed successfully'
  );
});
