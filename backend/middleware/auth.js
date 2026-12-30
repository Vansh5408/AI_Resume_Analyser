const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { AppError } = require('../utils/constants');

/**
 * Authentication middleware — verifies HS256 JWT and tokenVersion revocation
 */
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !/^bearer\s+/i.test(authHeader.trim())) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — no token',
      code: 'AUTH_NO_TOKEN',
    });
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — malformed token header',
      code: 'AUTH_MALFORMED_TOKEN',
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || !jwtSecret.trim()) {
    return next(
      new AppError('Authentication is not configured on the server', 500, 'AUTH_MISCONFIGURED')
    );
  }

  const token = parts[1];

  let decoded;
  try {
    decoded = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Session expired. Please log in again.',
        code: 'AUTH_TOKEN_EXPIRED',
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  if (!decoded || typeof decoded.id !== 'string' || !mongoose.isValidObjectId(decoded.id)) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token payload',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  if (decoded.tokenVersion !== undefined && !Number.isInteger(decoded.tokenVersion)) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token payload',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  try {
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User no longer exists',
        code: 'AUTH_USER_NOT_FOUND',
      });
    }

    const currentVersion = user.tokenVersion || 0;
    const tokenVersion = decoded.tokenVersion === undefined ? 0 : decoded.tokenVersion;
    if (tokenVersion !== currentVersion) {
      return res.status(401).json({
        success: false,
        message: 'Session has been revoked. Please log in again.',
        code: 'AUTH_TOKEN_REVOKED',
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Generate HS256 JWT token carrying the user's current tokenVersion
 */
const generateToken = (userId, tokenVersion = 0) => {
  return jwt.sign(
    { id: String(userId), tokenVersion },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
};

module.exports = { protect, generateToken };
