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
const { verifyUnsubscribeToken } = require('../utils/unsubscribeToken');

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

function sendError(res, statusCode, code, message, meta = {}) {
  res.locals.errorCode = code;
  if (typeof meta.field === 'string' && /^[a-zA-Z0-9_]{1,40}$/.test(meta.field)) {
    res.locals.errorField = meta.field;
  }
  if (typeof meta.reason === 'string' && /^[a-zA-Z0-9_]{1,64}$/.test(meta.reason)) {
    res.locals.errorReason = meta.reason;
  }
  const payload = {
    success: false,
    message,
    code,
  };
  if (code === 'VALIDATION_ERROR' && meta.field) {
    payload.field = meta.field;
  }
  return res.status(statusCode).json(payload);
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    targetRole: user.targetRole || '',
    experienceLevel: user.experienceLevel || '',
    emailRemindersEnabled: user.emailRemindersEnabled !== false,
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
      const missingField = !isNonEmptyString(name)
        ? 'name'
        : !isNonEmptyString(email)
          ? 'email'
          : 'password';
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Name, email, and password are required',
        { field: missingField, reason: 'missing_required' }
      );
    }

    const trimmedName = sanitizeSingleLine(name);
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Name must be between 2 and 50 characters',
        { field: 'name', reason: 'invalid_name_length' }
      );
    }

    if (!isValidEmail(email)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Please enter a valid email address',
        { field: 'email', reason: 'invalid_email' }
      );
    }

    if (password.length < 8 || password.length > 128) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Password must be between 8 and 128 characters',
        { field: 'password', reason: 'invalid_password_length' }
      );
    }

    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Password must be at most 72 bytes',
        { field: 'password', reason: 'password_too_many_bytes' }
      );
    }

    if (isWeakPassword(password)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Please choose a stronger password that is not commonly used or repeating a single character',
        { field: 'password', reason: 'weak_password' }
      );
    }

    if (typeof targetRole !== 'string' || (targetRole !== '' && !ROLES.includes(targetRole))) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Invalid target role selection',
        { field: 'targetRole', reason: 'invalid_target_role' }
      );
    }

    if (
      typeof experienceLevel !== 'string' ||
      (experienceLevel !== '' && !EXPERIENCE_LEVELS.includes(experienceLevel))
    ) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Invalid experience level selection',
        { field: 'experienceLevel', reason: 'invalid_experience_level' }
      );
    }

    const normalizedEmail = normalizeEmail(email);
    const existingUser = await User.findOne({ email: normalizedEmail }).lean();
    if (existingUser) {
      return sendError(
        res,
        400,
        'EMAIL_EXISTS',
        'Email already registered',
        { field: 'email', reason: 'duplicate_email' }
      );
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
      return sendError(
        res,
        400,
        'EMAIL_EXISTS',
        'Email already registered',
        { field: 'email', reason: 'duplicate_key_index' }
      );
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
      return sendError(res, 400, 'VALIDATION_ERROR', 'Email and password are required');
    }

    if (email.length > 254) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Email must be at most 254 characters');
    }

    if (password.length > 128) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Password must be at most 128 characters');
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+password +tokenVersion +failedLoginAttempts +lockUntil'
    );

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      return sendError(
        res,
        429,
        'ACCOUNT_LOCKED',
        'Too many failed login attempts. Please try again later.'
      );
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
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid credentials');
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
 * @desc    Update name, targetRole, experienceLevel, or emailRemindersEnabled
 */
exports.updateProfile = async (req, res, next) => {
  try {
    const { name, targetRole, experienceLevel, emailRemindersEnabled } = req.body || {};
    const updates = {};

    if (name !== undefined) {
      const sanitizedName = sanitizeSingleLine(name);
      if (!sanitizedName || sanitizedName.length < 2 || sanitizedName.length > 50) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Name must be between 2 and 50 characters',
          { field: 'name', reason: 'invalid_name_length' }
        );
      }
      updates.name = sanitizedName;
    }

    if (targetRole !== undefined) {
      if (typeof targetRole !== 'string' || (targetRole !== '' && !ROLES.includes(targetRole))) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Invalid target role selection',
          { field: 'targetRole', reason: 'invalid_target_role' }
        );
      }
      updates.targetRole = targetRole;
    }

    if (experienceLevel !== undefined) {
      if (
        typeof experienceLevel !== 'string' ||
        (experienceLevel !== '' && !EXPERIENCE_LEVELS.includes(experienceLevel))
      ) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Invalid experience level selection',
          { field: 'experienceLevel', reason: 'invalid_experience_level' }
        );
      }
      updates.experienceLevel = experienceLevel;
    }

    if (emailRemindersEnabled !== undefined) {
      if (typeof emailRemindersEnabled !== 'boolean') {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Email reminders preference must be a boolean',
          { field: 'emailRemindersEnabled', reason: 'invalid_email_reminders_enabled' }
        );
      }
      updates.emailRemindersEnabled = emailRemindersEnabled;
      updates.emailRemindersUpdatedAt = new Date();
    }

    if (Object.keys(updates).length === 0) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'No valid profile fields provided to update',
        { reason: 'no_valid_fields' }
      );
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updatedUser) {
      return sendError(
        res,
        404,
        'NOT_FOUND',
        'User not found',
        { reason: 'user_not_found' }
      );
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
      const missingField = typeof currentPassword !== 'string' ? 'currentPassword' : 'newPassword';
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Current password and new password are required',
        { field: missingField, reason: 'missing_required' }
      );
    }

    if (currentPassword.length > 128) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Current password must be at most 128 characters',
        { field: 'currentPassword', reason: 'invalid_password_length' }
      );
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'New password must be between 8 and 128 characters',
        { field: 'newPassword', reason: 'invalid_password_length' }
      );
    }

    if (Buffer.byteLength(newPassword, 'utf8') > MAX_PASSWORD_BYTES) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'New password must be at most 72 bytes',
        { field: 'newPassword', reason: 'password_too_many_bytes' }
      );
    }

    if (isWeakPassword(newPassword)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Please choose a stronger password that is not commonly used or repeating a single character',
        { field: 'newPassword', reason: 'weak_password' }
      );
    }

    if (currentPassword === newPassword) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'New password must be different from your current password',
        { field: 'newPassword', reason: 'same_as_current_password' }
      );
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return sendError(
        res,
        404,
        'NOT_FOUND',
        'User not found',
        { reason: 'user_not_found' }
      );
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return sendError(
        res,
        401,
        'INVALID_CREDENTIALS',
        'Current password is incorrect',
        { field: 'currentPassword', reason: 'incorrect_current_password' }
      );
    }

    const isSameAsCurrent = await user.comparePassword(newPassword);
    if (isSameAsCurrent) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'New password must be different from your current password',
        { field: 'newPassword', reason: 'same_as_current_password' }
      );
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

/**
 * @route   POST /api/auth/unsubscribe
 * @desc    Unsubscribe from daily reminder emails via signed token (supports RFC 8058 one-click POST)
 */
exports.unsubscribeEmailReminders = async (req, res, next) => {
  try {
    const bodyToken = req.body?.token;
    const queryToken = req.query?.token;
    const rawToken =
      bodyToken !== undefined
        ? typeof bodyToken === 'string'
          ? bodyToken.trim()
          : ''
        : typeof queryToken === 'string'
          ? queryToken.trim()
          : '';

    const verified = verifyUnsubscribeToken(rawToken);
    if (!verified) {
      return sendError(
        res,
        400,
        'INVALID_UNSUBSCRIBE_TOKEN',
        'Invalid or expired unsubscribe token',
        { field: 'token', reason: 'invalid_or_expired_token' }
      );
    }

    await User.updateOne(
      { _id: verified.userId },
      {
        $set: {
          emailRemindersEnabled: false,
          emailRemindersUpdatedAt: new Date(),
        },
      }
    );

    return res.json({
      success: true,
      message: 'You have been unsubscribed from daily reminder emails.',
    });
  } catch (error) {
    return next(error);
  }
};
