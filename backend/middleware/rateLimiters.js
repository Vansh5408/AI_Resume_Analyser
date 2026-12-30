const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { logSecurityEvent } = require('./security');

const WINDOW_15M_MS = 15 * 60 * 1000;

function skipHealthCheck(req) {
  const reqPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  return req.path === '/api/health' || reqPath === '/api/health';
}

function userOrIpKeyGenerator(req) {
  if (req.user && req.user._id) {
    return `user:${req.user._id.toString()}`;
  }
  return ipKeyGenerator(req.ip);
}

function createLimitHandler(limiterName, payload) {
  return (req, res, _next, options) => {
    logSecurityEvent('rate_limit_hit', {
      limiter: limiterName,
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
      userId: req.user && req.user._id ? req.user._id.toString() : undefined,
    });
    return res.status(options.statusCode || 429).json(payload);
  };
}

function resolveAiRateLimitMax() {
  const raw = process.env.AI_RATE_LIMIT_MAX;
  if (raw === undefined || String(raw).trim() === '') return 15;
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) return 15;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 15;
  return Math.min(parsed, 200);
}

const generalLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 200,
  skip: skipHealthCheck,
  handler: createLimitHandler('general', {
    success: false,
    message: 'Too many requests. Please try again later.',
    code: 'RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 20,
  skip: skipHealthCheck,
  handler: createLimitHandler('auth', {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    code: 'AUTH_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 15,
  skip: skipHealthCheck,
  handler: createLimitHandler('login', {
    success: false,
    message: 'Too many login attempts. Please try again later.',
    code: 'LOGIN_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 10,
  skip: skipHealthCheck,
  handler: createLimitHandler('register', {
    success: false,
    message: 'Too many registration attempts. Please try again later.',
    code: 'REGISTER_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

// Used after `protect` middleware so authenticated users are tracked per account
const passwordChangeLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 10,
  skip: skipHealthCheck,
  keyGenerator: userOrIpKeyGenerator,
  handler: createLimitHandler('password_change', {
    success: false,
    message: 'Too many password change attempts. Please try again later.',
    code: 'PASSWORD_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

// Used after `protect` middleware so authenticated users are tracked per account
const aiLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: () => resolveAiRateLimitMax(),
  skip: skipHealthCheck,
  keyGenerator: userOrIpKeyGenerator,
  handler: createLimitHandler('ai', {
    success: false,
    message: 'AI request limit reached. Please try again in a few minutes.',
    code: 'AI_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

// Used after `protect` middleware to throttle CPU-heavy ATS re-scoring
const rescoreLimiter = rateLimit({
  windowMs: WINDOW_15M_MS,
  max: 30,
  skip: skipHealthCheck,
  keyGenerator: userOrIpKeyGenerator,
  handler: createLimitHandler('rescore', {
    success: false,
    message: 'Too many re-score requests. Please try again in a few minutes.',
    code: 'RESCORE_RATE_LIMITED',
  }),
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = {
  generalLimiter,
  authLimiter,
  loginLimiter,
  registerLimiter,
  passwordChangeLimiter,
  aiLimiter,
  rescoreLimiter,
};
