const MAX_DEPTH = 10;

const SENSITIVE_META_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'token',
  'jwttoken',
  'authorization',
  'cookie',
  'set-cookie',
  'email',
  'secret',
  'jwt_secret',
  'apikey',
  'api_key',
  'openai_api_key',
  'mongodb_uri',
  'resumetext',
  'jobdescription',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Redact API keys, bearer tokens, and database connection URIs from log strings.
 */
function redactSecretPatterns(input) {
  const raw =
    typeof input === 'string'
      ? input
      : input && typeof input.message === 'string'
        ? input.message
        : String(input ?? '');

  return raw
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-[REDACTED]')
    .replace(/\bxkeysib-[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/\bxsmtpsib-[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, 'mongodb://[REDACTED]');
}

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const clean = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_META_KEYS.has(key.toLowerCase())) continue;
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      clean[key] = redactSecretPatterns(value).slice(0, 256);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      clean[key] = value;
    } else {
      clean[key] = redactSecretPatterns(String(value)).slice(0, 256);
    }
  }
  return clean;
}

/**
 * Emit structured security audit logs without raw secrets, tokens, or PII emails.
 */
function logSecurityEvent(event, meta = {}) {
  const level = meta && meta.level === 'error' ? 'error' : 'warn';
  const entry = {
    type: 'security_event',
    level,
    event: typeof event === 'string' ? event.slice(0, 64) : 'unknown_event',
    timestamp: new Date().toISOString(),
    ...sanitizeMeta(meta),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else {
    console.warn(line);
  }
}

function isDangerousKey(key) {
  return key.startsWith('$') || key.includes('.') || DANGEROUS_KEYS.has(key);
}

function inspectValue(value, depth, ancestors) {
  if (value === null || typeof value !== 'object') {
    return { ok: true };
  }
  if (Buffer.isBuffer(value) || value instanceof Date || value instanceof RegExp) {
    return { ok: true };
  }
  if (depth > MAX_DEPTH) {
    return { ok: false, code: 'PAYLOAD_TOO_DEEP', message: 'Request payload nesting is too deep.' };
  }
  if (ancestors.has(value)) {
    return { ok: true };
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const res = inspectValue(value[i], depth + 1, ancestors);
        if (!res.ok) return res;
      }
      return { ok: true };
    }

    const keys = Object.getOwnPropertyNames(value);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (isDangerousKey(key)) {
        return {
          ok: false,
          code: 'INVALID_INPUT_KEY',
          message: 'Invalid input key detected.',
          key: key.slice(0, 40),
        };
      }
      const res = inspectValue(value[key], depth + 1, ancestors);
      if (!res.ok) return res;
    }
    return { ok: true };
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Reject MongoDB operator keys (`$*`, keys containing `.`) and prototype-pollution keys
 * across req.body and req.query with bounded recursion depth.
 */
function rejectDangerousKeys(req, res, next) {
  const sources = [
    ['body', req.body],
    ['query', req.query],
  ];

  for (const [source, container] of sources) {
    if (!container || typeof container !== 'object' || Buffer.isBuffer(container)) {
      continue;
    }
    const result = inspectValue(container, 0, new Set());
    if (!result.ok) {
      logSecurityEvent('dangerous_key_rejected', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
        source,
        code: result.code,
        key: result.key,
      });
      return res.status(400).json({
        success: false,
        message: result.message,
        code: result.code,
      });
    }
  }

  return next();
}

module.exports = {
  redactSecretPatterns,
  logSecurityEvent,
  rejectDangerousKeys,
};
