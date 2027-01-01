const crypto = require('crypto');
const { isValidObjectId } = require('./constants');

const DOMAIN_SEPARATOR = 'ai-careerforge-email-unsubscribe-v1';
const TOKEN_PURPOSE = 'email_unsubscribe';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_TOKEN_LENGTH = 512;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;

function deriveSigningKey(env = process.env) {
  const source = env && typeof env === 'object' ? env : process.env;
  const override =
    typeof source.UNSUBSCRIBE_SECRET === 'string'
      ? source.UNSUBSCRIBE_SECRET.trim()
      : '';
  const jwtSecret =
    typeof source.JWT_SECRET === 'string' ? source.JWT_SECRET.trim() : '';
  const baseSecret = override || jwtSecret;
  if (!baseSecret) return null;
  return crypto.createHmac('sha256', baseSecret).update(DOMAIN_SEPARATOR).digest();
}

function normalizeUserId(userId) {
  if (typeof userId === 'string') {
    const trimmed = userId.trim();
    return isValidObjectId(trimmed) ? trimmed : null;
  }
  if (userId && typeof userId === 'object' && typeof userId.toString === 'function') {
    const str = userId.toString();
    return isValidObjectId(str) ? str : null;
  }
  return null;
}

function resolveTtlMs(options = {}) {
  const rawMax = options.maxTtlMs;
  const maxTtlMs =
    typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax > 0
      ? Math.floor(rawMax)
      : DEFAULT_MAX_TTL_MS;
  const rawTtl = options.ttlMs;
  if (typeof rawTtl !== 'number' || !Number.isFinite(rawTtl) || rawTtl <= 0) {
    return Math.min(DEFAULT_TTL_MS, maxTtlMs);
  }
  return Math.min(Math.floor(rawTtl), maxTtlMs);
}

/**
 * Returns true when an HMAC signing secret (UNSUBSCRIBE_SECRET or JWT_SECRET) is available.
 *
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env=process.env]
 * @returns {boolean}
 */
function isUnsubscribeTokenConfigured(env = process.env) {
  return deriveSigningKey(env) !== null;
}

/**
 * Create a stateless HMAC-SHA256 email unsubscribe token for a user ID.
 * Returns null if signing secret is missing or userId is not a valid ObjectId.
 *
 * @param {string|object} userId
 * @param {{ ttlMs?: number, maxTtlMs?: number, nowMs?: number, env?: NodeJS.ProcessEnv|Record<string, string|undefined> }} [options]
 * @returns {string|null}
 */
function createUnsubscribeToken(userId, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const key = deriveSigningKey(opts.env);
  const normalizedId = normalizeUserId(userId);
  if (!key || !normalizedId) return null;

  const nowMs =
    typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs)
      ? Math.floor(opts.nowMs)
      : Date.now();
  const ttlMs = resolveTtlMs(opts);

  const payload = {
    uid: normalizedId,
    p: TOKEN_PURPOSE,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signatureB64 = crypto
    .createHmac('sha256', key)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signatureB64}`;
}

/**
 * Verify a stateless email unsubscribe token using constant-time HMAC comparison.
 * Never throws on malformed input; returns null if secret is missing, invalid, or expired.
 *
 * @param {string} token
 * @param {{ nowMs?: number, env?: NodeJS.ProcessEnv|Record<string, string|undefined> }} [options]
 * @returns {{ userId: string, iat: number, exp: number }|null}
 */
function verifyUnsubscribeToken(token, options = {}) {
  try {
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
      return null;
    }
    const opts = options && typeof options === 'object' ? options : {};
    const key = deriveSigningKey(opts.env);
    if (!key) return null;

    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, signatureB64] = parts;
    if (
      !payloadB64 ||
      !signatureB64 ||
      !BASE64URL_REGEX.test(payloadB64) ||
      !BASE64URL_REGEX.test(signatureB64)
    ) {
      return null;
    }

    const expectedSig = crypto.createHmac('sha256', key).update(payloadB64).digest();
    const providedSig = Buffer.from(signatureB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      providedSig.toString('base64url') !== signatureB64 ||
      !crypto.timingSafeEqual(expectedSig, providedSig)
    ) {
      return null;
    }

    const parsedJson = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const payload = JSON.parse(parsedJson);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }
    if (payload.p !== TOKEN_PURPOSE) return null;
    if (typeof payload.uid !== 'string' || !isValidObjectId(payload.uid)) return null;
    if (typeof payload.exp !== 'number' || !Number.isSafeInteger(payload.exp)) return null;
    if (typeof payload.iat !== 'number' || !Number.isSafeInteger(payload.iat)) return null;
    if (payload.exp <= payload.iat) return null;

    const nowMs =
      typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs)
        ? Math.floor(opts.nowMs)
        : Date.now();
    if (payload.exp <= nowMs) return null;

    return {
      userId: payload.uid,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Build an RFC 8058 POST unsubscribe URL carrying a signed token query parameter.
 * Returns null if baseUrl is invalid (non-http/https, credentials, query/hash) or secret missing.
 *
 * @param {string|object} userId
 * @param {string} baseUrl
 * @param {{ ttlMs?: number, maxTtlMs?: number, nowMs?: number, env?: NodeJS.ProcessEnv|Record<string, string|undefined>, requireHttps?: boolean }} [options]
 * @returns {string|null}
 */
function buildUnsubscribeUrl(userId, baseUrl, options = {}) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) return null;

  let parsed;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const opts = options && typeof options === 'object' ? options : {};
  const env = opts.env && typeof opts.env === 'object' ? opts.env : process.env;
  const isProduction = String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (opts.requireHttps !== false && isProduction && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;

  const token = createUnsubscribeToken(userId, opts);
  if (!token) return null;

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const cleanBase = `${parsed.origin}${normalizedPath}`;
  return `${cleanBase}/api/auth/unsubscribe?token=${encodeURIComponent(token)}`;
}

module.exports = {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  buildUnsubscribeUrl,
  isUnsubscribeTokenConfigured,
};
