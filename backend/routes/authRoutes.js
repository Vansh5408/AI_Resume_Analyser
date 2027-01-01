const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getMe,
  logout,
  updateProfile,
  changePassword,
  unsubscribeEmailReminders,
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const {
  authLimiter,
  loginLimiter,
  registerLimiter,
  passwordChangeLimiter,
} = require('../middleware/rateLimiters');

// Apply dedicated rate limiters ONLY to credential endpoints (never /me)
router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);
router.get('/me', protect, getMe);
router.post('/logout', protect, logout);
router.patch('/profile', protect, updateProfile);
router.patch('/password', protect, passwordChangeLimiter, changePassword);
router.post('/unsubscribe', authLimiter, unsubscribeEmailReminders);

module.exports = router;
