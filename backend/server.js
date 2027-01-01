const crypto = require('crypto');
const path = require('path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const helmet = require('helmet');
const { connectDB, disconnectDB, getDbStatus } = require('./config/db');
const { generalLimiter } = require('./middleware/rateLimiters');
const { parseJwtExpiresIn } = require('./middleware/auth');
const {
  rejectDangerousKeys,
  redactSecretPatterns,
  logSecurityEvent,
} = require('./middleware/security');
const { isAiConfigured } = require('./utils/openai');
const { AppError } = require('./utils/constants');
const { startCronService, stopCronService } = require('./services/cronService');

// Load backend/.env when present (never overrides platform env vars such as Render's)
dotenv.config({ path: path.resolve(__dirname, '.env') });

function resolveTrustProxy() {
  const isProd = process.env.NODE_ENV === 'production';
  const isRender = process.env.RENDER === 'true';
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw.trim() === '') {
    return isProd || isRender ? 1 : false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') {
    if (isProd) {
      throw new Error(
        'TRUST_PROXY="true" is not permitted in production. Set an explicit hop count (e.g., 1) or "false".'
      );
    }
    return true;
  }
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) {
    return Number.parseInt(normalized, 10);
  }
  throw new Error('TRUST_PROXY must be "true", "false", or a non-negative integer');
}

function validateFrontendOrigins(rawOrigins, isProd) {
  const origins = String(rawOrigins || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.length === 0) {
    if (isProd) {
      throw new Error(
        'FRONTEND_URL must be configured with one or more https:// origins in production.'
      );
    }
    return ['http://localhost:3000', 'http://localhost:5173'];
  }

  for (const origin of origins) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid origin in FRONTEND_URL: "${origin}"`);
    }
    if (parsed.origin !== origin) {
      throw new Error(
        `FRONTEND_URL entries must be pure origins without paths or queries: "${origin}"`
      );
    }
    if (isProd) {
      if (parsed.protocol !== 'https:') {
        throw new Error(`FRONTEND_URL origins must use https:// in production: "${origin}"`);
      }
    } else if (parsed.protocol !== 'https:') {
      const isLocalHttp =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (!isLocalHttp) {
        throw new Error(
          `FRONTEND_URL HTTP origins are only permitted for localhost/127.0.0.1 in non-production: "${origin}"`
        );
      }
    }
  }

  return origins;
}

function validateEnv() {
  const isProd = process.env.NODE_ENV === 'production';
  const missing = [];
  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    missing.push('MONGODB_URI');
  }
  if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
    missing.push('JWT_SECRET');
  }
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (process.env.PORT !== undefined && String(process.env.PORT).trim() !== '') {
    const rawPort = String(process.env.PORT).trim();
    const portNum = Number(rawPort);
    if (!/^\d+$/.test(rawPort) || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('PORT must be an integer between 1 and 65535');
    }
  }

  if (process.env.JWT_EXPIRES_IN !== undefined && String(process.env.JWT_EXPIRES_IN).trim() !== '') {
    parseJwtExpiresIn(process.env.JWT_EXPIRES_IN, { enforceMax: isProd });
  }

  if (
    process.env.AI_RATE_LIMIT_MAX !== undefined &&
    String(process.env.AI_RATE_LIMIT_MAX).trim() !== ''
  ) {
    const rawMax = String(process.env.AI_RATE_LIMIT_MAX).trim();
    const maxNum = Number(rawMax);
    if (!/^\d+$/.test(rawMax) || !Number.isSafeInteger(maxNum) || maxNum < 1 || maxNum > 200) {
      throw new Error('AI_RATE_LIMIT_MAX must be an integer between 1 and 200');
    }
  }

  if (
    process.env.DAILY_AI_LIMIT !== undefined &&
    String(process.env.DAILY_AI_LIMIT).trim() !== ''
  ) {
    const rawDailyLimit = String(process.env.DAILY_AI_LIMIT).trim();
    const dailyLimitNum = Number(rawDailyLimit);
    if (
      !/^\d+$/.test(rawDailyLimit) ||
      !Number.isSafeInteger(dailyLimitNum) ||
      dailyLimitNum < 0 ||
      dailyLimitNum > 10000
    ) {
      throw new Error('DAILY_AI_LIMIT must be an integer between 0 and 10000');
    }
  }

  resolveTrustProxy();

  if (process.env.RENDER === 'true' && !isProd) {
    console.warn(
      'SECURITY WARNING: Running on Render with NODE_ENV != "production". Set NODE_ENV=production in the Render dashboard to enforce strict CORS, TLS, JWT, and error-logging guards.'
    );
  }

  const secret = process.env.JWT_SECRET.trim();
  if (secret.length < 32 || /change-this/i.test(secret)) {
    const msg =
      'JWT_SECRET is shorter than 32 characters or uses a placeholder value. Rotate it to a strong random secret (>=32 bytes).';
    if (isProd) {
      throw new Error(`Invalid environment configuration: ${msg}`);
    }
    console.warn(`SECURITY WARNING: ${msg}`);
  }

  validateFrontendOrigins(process.env.FRONTEND_URL, isProd);

  if (!isAiConfigured()) {
    console.warn(
      'INFO: OPENAI_API_KEY is not configured or uses a placeholder. Running in algorithmic fallback mode.'
    );
  }
}

const ALLOWED_PROD_CLIENT_ORIGINS = [
  'https://ai-resume-analyser-silk-theta.vercel.app',
  'https://ai-resume-analyser-l46g3wxj8-vansh-jindals-projects.vercel.app',
];

const ALLOWED_DEV_CLIENT_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
];

function buildCorsOptionsDelegate() {
  const isProd = process.env.NODE_ENV === 'production';
  // FRONTEND_URL validation remains strict https://-only in production.
  const envOrigins = validateFrontendOrigins(process.env.FRONTEND_URL, isProd);
  const defaultOrigins = isProd
    ? ALLOWED_PROD_CLIENT_ORIGINS
    : [...ALLOWED_PROD_CLIENT_ORIGINS, ...ALLOWED_DEV_CLIENT_ORIGINS];
  const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

  return (req, callback) => {
    const options = {
      origin: (origin, originCallback) => {
        // Allow non-browser / same-origin health probes without Origin header
        if (!origin) return originCallback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) {
          return originCallback(null, true);
        }
        logSecurityEvent('cors_denied', {
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
          origin: normalized.slice(0, 120),
        });
        return originCallback(new AppError('Origin not allowed by CORS policy', 403, 'CORS_DENIED'));
      },
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      optionsSuccessStatus: 204,
    };
    return callback(null, options);
  };
}

function createApp() {
  const app = express();

  // Respect X-Forwarded-* headers only when explicitly configured (or 1 hop in production)
  app.set('trust proxy', resolveTrustProxy());

  // Request ID & structured access logging (never logs headers, tokens, or payloads)
  app.use((req, res, next) => {
    const rawRequestId = req.headers['x-request-id'];
    const requestId =
      typeof rawRequestId === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(rawRequestId)
        ? rawRequestId
        : crypto.randomUUID();
    const start = Date.now();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      if (req.path === '/api/health' && res.statusCode === 200) return;
      const durationMs = Date.now() - start;
      const logEntry = {
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs,
      };
      if (typeof res.locals?.errorCode === 'string' && /^[A-Z0-9_]{1,64}$/.test(res.locals.errorCode)) {
        logEntry.code = res.locals.errorCode;
      }
      if (typeof res.locals?.errorField === 'string' && /^[a-zA-Z0-9_]{1,40}$/.test(res.locals.errorField)) {
        logEntry.field = res.locals.errorField;
      }
      if (typeof res.locals?.errorReason === 'string' && /^[a-zA-Z0-9_]{1,64}$/.test(res.locals.errorReason)) {
        logEntry.reason = res.locals.errorReason;
      }
      console.log(JSON.stringify(logEntry));
    });
    next();
  });

  // Security headers (strict CSP tailored for a JSON API)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  const corsMiddleware = cors(buildCorsOptionsDelegate());
  app.use(corsMiddleware);
  app.options('*', corsMiddleware);

  // Disable caching on all API responses to protect authenticated PII/tokens
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Root liveness/info endpoint (Express handles HEAD / automatically; exempt from /api rate limits & body parsing)
  app.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      status: 'ok',
      service: 'AI CareerForge API',
      timestamp: new Date().toISOString(),
    });
  });

  // Health check — intentionally exempt from rate limiting and body parsing (minimal payload)
  app.get('/api/health', (_req, res) => {
    const healthy = getDbStatus() === 'connected';
    return res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
    });
  });

  // General API rate limiter BEFORE body parsers to block unauthenticated parse floods
  app.use('/api', generalLimiter);

  // Strict payload size limits
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', express.urlencoded({ extended: false, limit: '1mb' }));

  // Reject MongoDB operator keys and prototype-pollution keys across req.body and req.query
  app.use('/api', rejectDangerousKeys);

  // API Routes
  app.use('/api/auth', require('./routes/authRoutes'));
  app.use('/api/resume', require('./routes/resumeRoutes'));
  app.use('/api/interview', require('./routes/interviewRoutes'));
  app.use('/api/analytics', require('./routes/analyticsRoutes'));

  // JSON 404 for unknown API routes (including exact /api)
  app.use('/api', (req, res) => {
    return res.status(404).json({
      success: false,
      message: 'API route not found',
      code: 'NOT_FOUND',
    });
  });

  // Centralized error handler (never leaks internal error messages on 500s)
  app.use((err, req, res, _next) => {
    if (res.headersSent) {
      return _next(err);
    }

    if (!err || typeof err !== 'object') {
      console.error(
        JSON.stringify({
          level: 'error',
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
          name: 'NonObjectError',
          message: redactSecretPatterns(String(err)),
        })
      );
      return res.status(500).json({
        success: false,
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }

    if (err instanceof AppError) {
      res.locals.errorCode = err.code;
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
      });
    }

    if (
      err.type === 'entity.parse.failed' ||
      (err instanceof SyntaxError && err.status === 400 && 'body' in err)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Malformed JSON request body',
        code: 'INVALID_JSON',
      });
    }

    if (err.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        message: 'Request payload is too large',
        code: 'PAYLOAD_TOO_LARGE',
      });
    }

    if (err.name === 'MulterError') {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.',
          code: 'LIMIT_FILE_SIZE',
        });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          message: 'Please upload only one PDF file.',
          code: 'LIMIT_FILE_COUNT',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          success: false,
          message: 'Unexpected file field. Please upload a single PDF using the "resume" field.',
          code: 'LIMIT_UNEXPECTED_FILE',
        });
      }
      return res.status(400).json({
        success: false,
        message: 'Invalid file upload request.',
        code: err.code || 'UPLOAD_ERROR',
      });
    }

    if (err.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid identifier format',
        code: 'INVALID_ID',
      });
    }

    if (err.name === 'ValidationError') {
      const firstKey =
        err.errors && typeof err.errors === 'object' ? Object.keys(err.errors)[0] : '';
      const safeField = /^[a-zA-Z0-9_]{1,40}$/.test(firstKey) ? firstKey : undefined;
      const rawMsg = safeField && typeof err.errors[safeField]?.message === 'string'
        ? err.errors[safeField].message.trim()
        : '';
      const safeMessage =
        rawMsg && !rawMsg.includes('Cast ') && !rawMsg.includes('enum value')
          ? redactSecretPatterns(rawMsg).slice(0, 200)
          : 'Validation failed. Please check your input.';
      res.locals.errorCode = 'VALIDATION_ERROR';
      if (safeField) res.locals.errorField = safeField;
      res.locals.errorReason = 'mongoose_validation';
      return res.status(400).json({
        success: false,
        message: safeMessage,
        code: 'VALIDATION_ERROR',
        ...(safeField ? { field: safeField } : {}),
      });
    }

    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A record with that unique value already exists',
        code: 'DUPLICATE_KEY',
      });
    }

    const errorLog = {
      level: 'error',
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
      code: err.code,
      message: redactSecretPatterns(err.message),
      name: err.name,
    };
    if (process.env.NODE_ENV !== 'production' && err.stack) {
      errorLog.stack = redactSecretPatterns(err.stack);
    }
    console.error(JSON.stringify(errorLog));

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}

let server = null;
let isShuttingDown = false;
let processHandlersAttached = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}. Shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  let closeAllTimer = null;
  let finalExitCode = exitCode;

  try {
    const cronStopPromise = Promise.resolve()
      .then(() => stopCronService(4000))
      .catch((err) => {
        console.error(
          'Error stopping cron service:',
          redactSecretPatterns(err?.message || String(err))
        );
      });

    const httpClosePromise = server
      ? (() => {
          const activeServer = server;
          return new Promise((resolve) => {
            closeAllTimer = setTimeout(() => {
              activeServer.closeAllConnections?.();
            }, 5000);
            closeAllTimer.unref();

            activeServer.close((err) => {
              if (err) {
                console.error('Error closing HTTP server:', err.message);
                finalExitCode = 1;
              }
              resolve();
            });
            activeServer.closeIdleConnections?.();
          });
        })()
      : Promise.resolve();

    await Promise.allSettled([httpClosePromise, cronStopPromise]);
    await disconnectDB();
    console.log('Graceful shutdown complete.');
    process.exit(finalExitCode);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  } finally {
    if (closeAllTimer) clearTimeout(closeAllTimer);
    clearTimeout(forceTimer);
  }
}

function attachProcessHandlers() {
  if (processHandlersAttached) return;
  processHandlersAttached = true;

  process.on('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Promise Rejection:', redactSecretPatterns(reason?.message || String(reason)));
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', redactSecretPatterns(err?.message || String(err)));
    shutdown('uncaughtException', 1);
  });
}

async function startServer() {
  attachProcessHandlers();
  validateEnv();
  await connectDB();

  const app = createApp();
  const PORT = Number(process.env.PORT) || 5000;

  server = await new Promise((resolve, reject) => {
    const httpServer = app.listen(PORT, () => {
      httpServer.off('error', onError);
      console.log(
        `AI CareerForge API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`
      );
      resolve(httpServer);
    });
    httpServer.keepAliveTimeout = 65000;
    httpServer.headersTimeout = 66000;
    httpServer.requestTimeout = 75000;
    const onError = (err) => {
      reject(err);
    };
    httpServer.once('error', onError);
  });

  try {
    startCronService();
  } catch (err) {
    console.error(
      'Failed to initialize cron service:',
      redactSecretPatterns(err?.message || String(err))
    );
  }

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', redactSecretPatterns(err?.message || String(err)));
    process.exit(1);
  });
}

module.exports = { createApp, validateEnv, startServer, resolveTrustProxy };
