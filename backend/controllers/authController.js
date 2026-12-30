const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { generateToken } = require('../middleware/auth');
const {
  ROLES,
  EXPERIENCE_LEVELS,
  AppError,
  isNonEmptyString,
  isValidEmail,
  normalizeEmail,
  sanitizeSingleLine,
} = require('../utils/constants');

// Dummy hash used to equalize timing when a login email does not exist
const DUMMY_PASSWORD_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO1uF6H1y4g9xP/j4j5t0qT7nJ4H8hX8K';
const MAX_PASSWORD_BYTES = 72;
const MAX_FAILED_LOGIN_ATTEMPTS = 10;
const ACCOUNT_LOCK_DURATION_MS = 15 * 60 * 1000;
const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'letmein123',
  'admin123',
  'welcome1',
  'iloveyou',
]);

function isWeakPassword(password) {
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) return true;
  const chars = Array.from(password);
  return chars.length > 0 && chars.every((ch) => ch === chars[0]);
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    targetRole: user.targetRole || '',
    experienceLevel: user.experienceLevel || '',
    createdAt: user.createdAt,
  };
}

/**
 * @route   POST /api/auth/register
 * @desc    Register a new user
 */
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, targetRole = '', experienceLevel = '' } = req.body || {};

    if (!isNonEmptyString(name) || !isNonEmptyString(email) || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are required',
        code: 'VALIDATION_ERROR',
      });
    }

    const trimmedName = sanitizeSingleLine(name);
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 50 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address',
        code: 'VALIDATION_ERROR',
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 8 and 128 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at most 72 bytes',
        code: 'VALIDATION_ERROR',
      });
    }

    if (isWeakPassword(password)) {
      return res.status(400).json({
        success: false,
        message: 'Please choose a stronger password that is not commonly used or repeating a single character',
        code: 'VALIDATION_ERROR',
      });
    }

    if (typeof targetRole !== 'string' || (targetRole !== '' && !ROLES.includes(targetRole))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid target role selection',
        code: 'VALIDATION_ERROR',
      });
    }

    if (
      typeof experienceLevel !== 'string' ||
      (experienceLevel !== '' && !EXPERIENCE_LEVELS.includes(experienceLevel))
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid experience level selection',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const existingUser = await User.findOne({ email: normalizedEmail }).lean();
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered',
        code: 'EMAIL_EXISTS',
      });
    }

    const user = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      password,
      targetRole,
      experienceLevel,
    });

    const token = generateToken(user._id, user.tokenVersion || 0);

    return res.status(201).json({
      success: true,
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered',
        code: 'EMAIL_EXISTS',
      });
    }
    return next(error);
  }
};

/**
 * @route   POST /api/auth/login
 * @desc    Login user (supports legacy 6+ char passwords)
 */
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (!isNonEmptyString(email) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
        code: 'VALIDATION_ERROR',
      });
    }

    if (email.length > 254) {
      return res.status(400).json({
        success: false,
        message: 'Email must be at most 254 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at most 128 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+password +tokenVersion +failedLoginAttempts +lockUntil'
    );

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
        code: 'INVALID_CREDENTIALS',
      });
    }

    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      return res.status(429).json({
        success: false,
        message: 'Too many failed login attempts. Please try again later.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      const now = new Date();
      const lockUntilDate = new Date(now.getTime() + ACCOUNT_LOCK_DURATION_MS);
      await User.findByIdAndUpdate(user._id, [
        {
          $set: {
            failedLoginAttempts: {
              $cond: [
                {
                  $and: [
                    { $ne: [{ $ifNull: ['$lockUntil', null] }, null] },
                    { $lte: ['$lockUntil', now] },
                  ],
                },
                1,
                { $add: [{ $ifNull: ['$failedLoginAttempts', 0] }, 1] },
              ],
            },
          },
        },
        {
          $set: {
            lockUntil: {
              $cond: [
                { $gte: ['$failedLoginAttempts', MAX_FAILED_LOGIN_ATTEMPTS] },
                lockUntilDate,
                null,
              ],
            },
          },
        },
      ]);
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
        code: 'INVALID_CREDENTIALS',
      });
    }

    if ((user.failedLoginAttempts || 0) > 0 || user.lockUntil) {
      await User.updateOne(
        { _id: user._id },
        { $set: { failedLoginAttempts: 0, lockUntil: null } }
      );
    }

    const token = generateToken(user._id, user.tokenVersion || 0);

    return res.json({
      success: true,
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/auth/me
 * @desc    Get current authenticated user (uses req.user loaded by protect)
 */
exports.getMe = async (req, res) => {
  return res.json({
    success: true,
    user: serializeUser(req.user),
  });
};

/**
 * @route   POST /api/auth/logout
 * @desc    Revoke all existing JWTs for this user by incrementing tokenVersion
 */
exports.logout = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(
      req.user._id,
      [{ $set: { tokenVersion: { $add: [{ $ifNull: ['$tokenVersion', 0] }, 1] } } }]
    );
    return res.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   PATCH /api/auth/profile
 * @desc    Update name, targetRole, or experienceLevel
 */
exports.updateProfile = async (req, res, next) => {
  try {
    const { name, targetRole, experienceLevel } = req.body || {};
    const updates = {};

    if (name !== undefined) {
      const sanitizedName = sanitizeSingleLine(name);
      if (!sanitizedName || sanitizedName.length < 2 || sanitizedName.length > 50) {
        return res.status(400).json({
          success: false,
          message: 'Name must be between 2 and 50 characters',
          code: 'VALIDATION_ERROR',
        });
      }
      updates.name = sanitizedName;
    }

    if (targetRole !== undefined) {
      if (typeof targetRole !== 'string' || (targetRole !== '' && !ROLES.includes(targetRole))) {
        return res.status(400).json({
          success: false,
          message: 'Invalid target role selection',
          code: 'VALIDATION_ERROR',
        });
      }
      updates.targetRole = targetRole;
    }

    if (experienceLevel !== undefined) {
      if (
        typeof experienceLevel !== 'string' ||
        (experienceLevel !== '' && !EXPERIENCE_LEVELS.includes(experienceLevel))
      ) {
        return res.status(400).json({
          success: false,
          message: 'Invalid experience level selection',
          code: 'VALIDATION_ERROR',
        });
      }
      updates.experienceLevel = experienceLevel;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid profile fields provided to update',
        code: 'VALIDATION_ERROR',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
        code: 'NOT_FOUND',
      });
    }

    return res.json({
      success: true,
      user: serializeUser(updatedUser),
      message: 'Profile updated successfully',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   PATCH /api/auth/password
 * @desc    Change password, revoke old JWTs via tokenVersion, and issue fresh token
 */
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required',
        code: 'VALIDATION_ERROR',
      });
    }

    if (currentPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Current password must be at most 128 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'New password must be between 8 and 128 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (Buffer.byteLength(newPassword, 'utf8') > MAX_PASSWORD_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at most 72 bytes',
        code: 'VALIDATION_ERROR',
      });
    }

    if (isWeakPassword(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Please choose a stronger password that is not commonly used or repeating a single character',
        code: 'VALIDATION_ERROR',
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password',
        code: 'VALIDATION_ERROR',
      });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
        code: 'NOT_FOUND',
      });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const isSameAsCurrent = await user.comparePassword(newPassword);
    if (isSameAsCurrent) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password',
        code: 'VALIDATION_ERROR',
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    const expectedTokenVersion = req.user.tokenVersion || 0;
    const tokenVersionFilter =
      expectedTokenVersion === 0
        ? { tokenVersion: { $in: [0, null] } }
        : { tokenVersion: expectedTokenVersion };
    const passwordUpdate =
      expectedTokenVersion === 0
        ? { $set: { password: hashedPassword, tokenVersion: 1 } }
        : { $set: { password: hashedPassword }, $inc: { tokenVersion: 1 } };

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        password: user.password,
        ...tokenVersionFilter,
      },
      passwordUpdate,
      { new: true }
    );

    if (!updatedUser) {
      return next(
        new AppError(
          'Session or password changed concurrently. Please sign in again.',
          409,
          'CONFLICT'
        )
      );
    }

    const token = generateToken(updatedUser._id, updatedUser.tokenVersion);

    return res.json({
      success: true,
      token,
      user: serializeUser(updatedUser),
      message: 'Password updated successfully',
    });
  } catch (error) {
    return next(error);
  }
};
