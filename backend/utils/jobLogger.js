const { redactSecretPatterns } = require('../middleware/security');
const { redactSensitiveText } = require('./constants');

const MAX_DEPTH = 6;
const MAX_ARRAY_ITEMS = 50;
const MAX_OBJECT_KEYS = 50;
const MAX_STRING_LENGTH = 1000;
const SENSITIVE_KEY_REGEX = /secret|password|token|apikey|api_key|authorization|cookie|uri|dsn/i;
const SAFE_BOOLEAN_KEYS = new Set(['hasApiKey']);
const EXTRA_SECRET_PATTERNS = [
  { regex: /\bxkeysib-[A-Za-z0-9_-]{8,}/g, replacement: '[REDACTED]' },
  { regex: /\bxsmtpsib-[A-Za-z0-9_-]{8,}/g, replacement: '[REDACTED]' },
  { regex: /sk-[A-Za-z0-9_-]{8,}/g, replacement: 'sk-[REDACTED]' },
  { regex: /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, replacement: 'Bearer [REDACTED]' },
  { regex: /(mongodb(?:\+srv)?):\/\/[^\s"'<>]+/gi, replacement: '$1://[REDACTED]' },
  { regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, replacement: '[REDACTED_EMAIL]' },
];
const VALID_LEVELS = new Set(['info', 'warn', 'error']);

function redactString(value) {
  let clean = redactSecretPatterns(String(value ?? ''));
  clean = redactSensitiveText(clean);
  for (const { regex, replacement } of EXTRA_SECRET_PATTERNS) {
    clean = clean.replace(regex, replacement);
  }
  return clean.slice(0, MAX_STRING_LENGTH);
}

function sanitizeValue(value, depth, ancestors) {
  if (value === null || value === undefined) return value;

  const type = typeof value;
  if (type === 'string') return redactString(value);
  if (type === 'boolean') return value;
  if (type === 'number') return Number.isFinite(value) ? value : String(value);
  if (type === 'bigint') return value.toString();
  if (type === 'symbol' || type === 'function') return `[${type}]`;

  if (Buffer.isBuffer(value)) {
    return `[Buffer length=${value.length}]`;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }
  if (value instanceof RegExp) {
    return String(value).slice(0, 128);
  }
  if (value instanceof Error) {
    return {
      name: redactString(value.name || 'Error').slice(0, 64),
      message: redactString(value.message || ''),
      ...(value.code !== undefined ? { code: redactString(value.code).slice(0, 64) } : {}),
    };
  }

  if (depth >= MAX_DEPTH) {
    return '[MaxDepth]';
  }
  if (ancestors.has(value)) {
    return '[Circular]';
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const limit = Math.min(value.length, MAX_ARRAY_ITEMS);
      const out = [];
      for (let i = 0; i < limit; i += 1) {
        out.push(sanitizeValue(value[i], depth + 1, ancestors));
      }
      if (value.length > limit) {
        out.push(`[+${value.length - limit} truncated]`);
      }
      return out;
    }

    const out = {};
    const keys = Object.keys(value);
    const limit = Math.min(keys.length, MAX_OBJECT_KEYS);
    for (let i = 0; i < limit; i += 1) {
      const key = keys[i];
      let propVal;
      try {
        propVal = value[key];
      } catch {
        out[key] = SENSITIVE_KEY_REGEX.test(key) ? '[REDACTED]' : '[Unreadable]';
        continue;
      }
      if (SENSITIVE_KEY_REGEX.test(key)) {
        if (SAFE_BOOLEAN_KEYS.has(key) && typeof propVal === 'boolean') {
          out[key] = propVal;
        } else {
          out[key] = '[REDACTED]';
        }
        continue;
      }
      if (propVal !== undefined) {
        out[key] = sanitizeValue(propVal, depth + 1, ancestors);
      }
    }
    if (keys.length > limit) {
      out._truncatedKeys = keys.length - limit;
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Recursively redact secret patterns, sensitive keys, and circular references for structured logs.
 */
function redactForLog(value) {
  try {
    return sanitizeValue(value, 0, new Set());
  } catch {
    return '[Unserializable]';
  }
}

/**
 * Emit a single-line structured JSON log for cron jobs. Never throws.
 */
function logJobEvent(payload = {}) {
  try {
    const rawLevel =
      typeof payload?.level === 'string' ? payload.level.trim().toLowerCase() : 'info';
    const level = VALID_LEVELS.has(rawLevel) ? rawLevel : 'info';

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      scope: 'cron',
      job:
        typeof payload?.job === 'string' && payload.job.trim()
          ? redactString(payload.job.trim()).slice(0, 80)
          : 'unknown',
      runId:
        typeof payload?.runId === 'string' && payload.runId.trim()
          ? redactString(payload.runId.trim()).slice(0, 80)
          : null,
      instanceId:
        typeof payload?.instanceId === 'string' && payload.instanceId.trim()
          ? redactString(payload.instanceId.trim()).slice(0, 120)
          : null,
      event:
        typeof payload?.event === 'string' && payload.event.trim()
          ? redactString(payload.event.trim()).slice(0, 80)
          : 'event',
      message:
        payload?.message !== undefined && payload?.message !== null
          ? redactString(payload.message)
          : '',
    };

    if (typeof payload?.durationMs === 'number' && Number.isFinite(payload.durationMs)) {
      entry.durationMs = Math.max(0, payload.durationMs);
    }
    if (typeof payload?.status === 'string' && payload.status.trim()) {
      entry.status = redactString(payload.status.trim()).slice(0, 40);
    }
    if (payload?.meta !== undefined && payload?.meta !== null) {
      const sanitizedMeta = redactForLog(payload.meta);
      if (
        sanitizedMeta &&
        typeof sanitizedMeta === 'object' &&
        (Array.isArray(sanitizedMeta) ? sanitizedMeta.length > 0 : Object.keys(sanitizedMeta).length > 0)
      ) {
        entry.meta = sanitizedMeta;
      } else if (typeof sanitizedMeta !== 'object') {
        entry.meta = sanitizedMeta;
      }
    }

    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
    return entry;
  } catch {
    try {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          scope: 'cron',
          job: 'unknown',
          runId: null,
          instanceId: null,
          event: 'log_serialization_error',
          message: 'Failed to serialize cron job log event.',
        })
      );
    } catch {
      // Never throw from logging.
    }
    return null;
  }
}

/**
 * Create a scoped logger bound to a specific cron job execution.
 */
function createJobLogger({ job, runId = null, instanceId = null } = {}) {
  const emit = (level, event, message, extra) => {
    const base = {
      level,
      job,
      runId,
      instanceId,
      event,
      message,
    };

    if (extra && typeof extra === 'object') {
      if (extra.runId !== undefined) base.runId = extra.runId;
      if (extra.instanceId !== undefined) base.instanceId = extra.instanceId;
      if (extra.durationMs !== undefined) base.durationMs = extra.durationMs;
      if (extra.status !== undefined) base.status = extra.status;

      const extraMeta = {};
      for (const [key, val] of Object.entries(extra)) {
        if (
          key === 'durationMs' ||
          key === 'status' ||
          key === 'meta' ||
          key === 'runId' ||
          key === 'instanceId'
        ) {
          continue;
        }
        extraMeta[key] = val;
      }

      if (extra.meta && typeof extra.meta === 'object' && !Array.isArray(extra.meta)) {
        base.meta = { ...extraMeta, ...extra.meta };
      } else if (extra.meta !== undefined) {
        base.meta = Object.keys(extraMeta).length > 0 ? { ...extraMeta, value: extra.meta } : extra.meta;
      } else if (Object.keys(extraMeta).length > 0) {
        base.meta = extraMeta;
      }
    }

    return logJobEvent(base);
  };

  return {
    info: (event, message, extra) => emit('info', event, message, extra),
    warn: (event, message, extra) => emit('warn', event, message, extra),
    error: (event, message, extra) => emit('error', event, message, extra),
  };
}

module.exports = {
  redactForLog,
  logJobEvent,
  createJobLogger,
};
