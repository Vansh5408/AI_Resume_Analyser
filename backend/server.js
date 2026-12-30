const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const helmet = require('helmet');
const { connectDB, disconnectDB, getDbStatus } = require('./config/db');
const { generalLimiter } = require('./middleware/rateLimiters');
const { isAiConfigured } = require('./utils/openai');
const { AppError } = require('./utils/constants');

// Load env vars before validating config or mounting routes
dotenv.config();

function resolveTrustProxy() {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw.trim() === '') {
    return process.env.NODE_ENV === 'production' ? 1 : false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) {
    return Number.parseInt(normalized, 10);
  }
  throw new Error('TRUST_PROXY must be "true", "false", or a non-negative integer');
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
    if (!/^\d+[smhdwMy]?$/.test(String(process.env.JWT_EXPIRES_IN).trim())) {
      throw new Error('JWT_EXPIRES_IN must match /^\\d+[smhdwMy]?$/');
    }
  }

  resolveTrustProxy();

  const secret = process.env.JWT_SECRET.trim();
  if (secret.length < 32 || /change-this/i.test(secret)) {
    const msg =
      'JWT_SECRET is shorter than 32 characters or uses a placeholder value. Rotate it to a strong random secret (>=32 bytes).';
    if (isProd) {
      throw new Error(`Invalid environment configuration: ${msg}`);
    }
    console.warn(`SECURITY WARNING: ${msg}`);
  }

  if (isProd && (!process.env.FRONTEND_URL || !process.env.FRONTEND_URL.trim())) {
    console.warn(
      'WARNING: FRONTEND_URL is not set in production. Browser cross-origin requests will be blocked by CORS.'
    );
  }

  if (!isAiConfigured()) {
    console.warn(
      'INFO: OPENAI_API_KEY is not configured or uses a placeholder. Running in algorithmic fallback mode.'
    );
  }
}

function buildCorsOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  const rawOrigins = process.env.FRONTEND_URL || '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (allowedOrigins.length === 0 && !isProd) {
    allowedOrigins.push('http://localhost:3000', 'http://localhost:5173');
  }

  return {
    origin: (origin, callback) => {
      // Allow non-browser / same-origin health probes without Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new AppError('Origin not allowed by CORS policy', 403, 'CORS_DENIED'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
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
      console.log(
        JSON.stringify({
          level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
          requestId,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          status: res.statusCode,
          durationMs,
        })
      );
    });
    next();
  });

  // Security headers
  app.use(helmet());
  app.use(cors(buildCorsOptions()));

  // Health check — intentionally exempt from rate limiting and body parsing
  app.get('/api/health', (req, res) => {
    const db = getDbStatus();
    const healthy = db === 'connected';
    return res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      db,
      uptimeSeconds: Math.floor(process.uptime()),
      aiConfigured: isAiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // General API rate limiter BEFORE body parsers to block unauthenticated parse floods
  app.use('/api', generalLimiter);

  // Strict payload size limits
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', express.urlencoded({ extended: false, limit: '1mb' }));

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
          message: String(err),
        })
      );
      return res.status(500).json({
        success: false,
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }

    if (err instanceof AppError) {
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
      const firstMsg = Object.values(err.errors || {})[0]?.message || 'Validation failed';
      return res.status(400).json({
        success: false,
        message: firstMsg,
        code: 'VALIDATION_ERROR',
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
      message: err.message,
      name: err.name,
    };
    if (process.env.NODE_ENV !== 'production' && err.stack) {
      errorLog.stack = err.stack;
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
    if (server) {
      const activeServer = server;
      await new Promise((resolve) => {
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
    }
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
    console.error('Unhandled Promise Rejection:', reason?.message || reason);
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err.message);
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
    const onError = (err) => {
      reject(err);
    };
    httpServer.once('error', onError);
  });

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = { createApp, validateEnv, startServer };
