const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { AppError } = require('../utils/constants');
const { logSecurityEvent } = require('./security');

const DEFAULT_JWT_ISSUER = 'ai-careerforge-api';
const DEFAULT_JWT_AUDIENCE = 'ai-careerforge-client';
const DEFAULT_JWT_EXPIRES_IN = '7d';
const MAX_JWT_EXPIRES_MS = 30 * 24 * 60 * 60 * 1000;
const UNIT_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

function parseJwtExpiresIn(rawValue, { enforceMax = false } = {}) {
  const value = String(rawValue || '').trim();
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) {
    throw new Error('JWT_EXPIRES_IN must be a positive duration matching /^\\d+[smhd]$/');
  }
  const amount = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('JWT_EXPIRES_IN must be greater than zero');
  }
  const ms = amount * UNIT_MS[match[2]];
  if (!Number.isSafeInteger(ms) || ms <= 0) {
    throw new Error('JWT_EXPIRES_IN is out of range');
  }
  if (enforceMax && ms > MAX_JWT_EXPIRES_MS) {
    throw new Error('JWT_EXPIRES_IN must not exceed 30d in production');
  }
  return { value, ms };
}

function getJwtConfig() {
  const issuer = (process.env.JWT_ISSUER || '').trim() || DEFAULT_JWT_ISSUER;
  const audience = (process.env.JWT_AUDIENCE || '').trim() || DEFAULT_JWT_AUDIENCE;
  const rawExpires = (process.env.JWT_EXPIRES_IN || '').trim() || DEFAULT_JWT_EXPIRES_IN;
  const isProd = process.env.NODE_ENV === 'production';
  const { value: expiresIn } = parseJwtExpiresIn(rawExpires, { enforceMax: isProd });
  return { issuer, audience, expiresIn };
}

/**
 * Authentication middleware — verifies HS256 JWT (iss/aud/maxAge) and tokenVersion revocation
 */
const protect = async (req, res, next) => {
  const reqPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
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
    logSecurityEvent('auth_malformed_header', { requestId: req.requestId, path: reqPath });
    return res.status(401).json({
      success: false,
      message: 'Not authorized — malformed token header',
      code: 'AUTH_MALFORMED_TOKEN',
    });
  }

  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  if (!jwtSecret) {
    return next(
      new AppError('Authentication is not configured on the server', 500, 'AUTH_MISCONFIGURED')
    );
  }

  const { issuer, audience, expiresIn } = getJwtConfig();
  const token = parts[1];

  let decoded;
  try {
    decoded = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
      issuer,
      audience,
      maxAge: expiresIn,
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      logSecurityEvent('auth_token_expired', { requestId: req.requestId, path: reqPath });
      return res.status(401).json({
        success: false,
        message: 'Session expired. Please log in again.',
        code: 'AUTH_TOKEN_EXPIRED',
      });
    }
    logSecurityEvent('auth_invalid_token', {
      requestId: req.requestId,
      path: reqPath,
      reason: error.name || 'VerifyError',
    });
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  if (!decoded || typeof decoded.id !== 'string' || !mongoose.isValidObjectId(decoded.id)) {
    logSecurityEvent('auth_invalid_payload', { requestId: req.requestId, path: reqPath });
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token payload',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  if (
    typeof decoded.tokenVersion !== 'number' ||
    !Number.isSafeInteger(decoded.tokenVersion) ||
    decoded.tokenVersion < 0
  ) {
    logSecurityEvent('auth_invalid_token_version', { requestId: req.requestId, path: reqPath });
    return res.status(401).json({
      success: false,
      message: 'Not authorized — invalid token payload',
      code: 'AUTH_INVALID_TOKEN',
    });
  }

  try {
    const user = await User.findById(decoded.id);
    if (!user) {
      logSecurityEvent('auth_user_not_found', { requestId: req.requestId, path: reqPath });
      return res.status(401).json({
        success: false,
        message: 'User no longer exists',
        code: 'AUTH_USER_NOT_FOUND',
      });
    }

    const currentVersion = user.tokenVersion ?? 0;
    if (decoded.tokenVersion !== currentVersion) {
      logSecurityEvent('auth_token_revoked', {
        requestId: req.requestId,
        path: reqPath,
        userId: user._id.toString(),
      });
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
 * Generate HS256 JWT token carrying iss/aud/jti and the user's current tokenVersion
 */
const generateToken = (userId, tokenVersion = 0) => {
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  if (!jwtSecret) {
    throw new AppError('Authentication is not configured on the server', 500, 'AUTH_MISCONFIGURED');
  }
  const { issuer, audience, expiresIn } = getJwtConfig();
  return jwt.sign(
    { id: String(userId), tokenVersion },
    jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn,
      issuer,
      audience,
      jwtid: crypto.randomUUID(),
    }
  );
};

module.exports = { protect, generateToken, parseJwtExpiresIn, getJwtConfig };
