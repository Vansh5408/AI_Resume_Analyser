const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Authentication middleware — verifies HS256 JWT and tokenVersion revocation
 */
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — no token',
      code: 'AUTH_NO_TOKEN',
    });
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || !parts[1]) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized — malformed token header',
      code: 'AUTH_MALFORMED_TOKEN',
    });
  }

  const token = parts[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    if (!decoded || typeof decoded.id !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Not authorized — invalid token payload',
        code: 'AUTH_INVALID_TOKEN',
      });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User no longer exists',
        code: 'AUTH_USER_NOT_FOUND',
      });
    }

    const currentVersion = user.tokenVersion || 0;
    const tokenVersion = typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : 0;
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
