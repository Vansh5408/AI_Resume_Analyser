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

function validateEnv() {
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

  const secret = process.env.JWT_SECRET.trim();
  if (secret.length < 32 || secret.includes('change-this')) {
    console.warn(
      'SECURITY WARNING: JWT_SECRET is shorter than 32 characters or uses a placeholder value. Rotate it to a strong random secret (>=32 bytes).'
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

  // Respect X-Forwarded-* headers behind Render / reverse proxies for accurate rate limiting
  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());
  app.use(cors(buildCorsOptions()));

  // Request ID & structured access logging (never logs headers, tokens, or payloads)
  app.use((req, res, next) => {
    const requestId = req.headers['x-request-id'] && typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id'].slice(0, 64)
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

  // Strict payload size limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Health check — intentionally exempt from rate limiting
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

  // General API rate limiter
  app.use('/api', generalLimiter);

  // API Routes
  app.use('/api/auth', require('./routes/authRoutes'));
  app.use('/api/resume', require('./routes/resumeRoutes'));
  app.use('/api/interview', require('./routes/interviewRoutes'));
  app.use('/api/analytics', require('./routes/analyticsRoutes'));

  // JSON 404 for unknown API routes
  app.use('/api/*', (req, res) => {
    return res.status(404).json({
      success: false,
      message: 'API route not found',
      code: 'NOT_FOUND',
    });
  });

  // Centralized error handler (never leaks internal error messages on 500s)
  app.use((err, req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
      });
    }

    if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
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

    console.error(
      JSON.stringify({
        level: 'error',
        requestId: req.requestId,
        message: err.message,
        name: err.name,
      })
    );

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

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}. Shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    console.log('Graceful shutdown complete.');
    process.exit(exitCode);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}

async function startServer() {
  validateEnv();
  await connectDB();

  const app = createApp();
  const PORT = Number(process.env.PORT) || 5000;

  server = app.listen(PORT, () => {
    console.log(
      `AI CareerForge API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`
    );
  });

  process.on('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Promise Rejection:', reason?.message || reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err.message);
    shutdown('uncaughtException', 1);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = { createApp, validateEnv, startServer };
