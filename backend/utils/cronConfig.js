const crypto = require('crypto');
const os = require('os');
const cron = require('node-cron');
const { sanitizeSingleLine } = require('./constants');

const DEFAULT_SCHEDULES = Object.freeze({
  dailyReminder: '0 9 * * *',
  cleanup: '0 3 * * *',
  statistics: '15 0 * * *',
  healthCheck: '*/15 * * * *',
  maintenance: '30 2 * * *',
});

const SCHEDULE_ENV_KEYS = Object.freeze({
  dailyReminder: 'CRON_DAILY_REMINDER_SCHEDULE',
  cleanup: 'CRON_CLEANUP_SCHEDULE',
  statistics: 'CRON_STATISTICS_SCHEDULE',
  healthCheck: 'CRON_HEALTH_CHECK_SCHEDULE',
  maintenance: 'CRON_MAINTENANCE_SCHEDULE',
});

const NUMERIC_OPTIONS = Object.freeze([
  { key: 'lockTtlMs', envKey: 'CRON_LOCK_TTL_MS', defaultValue: 600000, min: 30000, max: 3600000 },
  { key: 'logRetentionDays', envKey: 'CRON_LOG_RETENTION_DAYS', defaultValue: 30, min: 1, max: 365 },
  { key: 'reminderRetentionDays', envKey: 'CRON_REMINDER_RETENTION_DAYS', defaultValue: 90, min: 7, max: 365 },
  { key: 'reminderMinIdleHours', envKey: 'CRON_REMINDER_MIN_IDLE_HOURS', defaultValue: 24, min: 1, max: 168 },
  { key: 'reminderMaxAgeDays', envKey: 'CRON_REMINDER_MAX_AGE_DAYS', defaultValue: 14, min: 1, max: 90 },
  { key: 'reminderBatchSize', envKey: 'CRON_REMINDER_BATCH_SIZE', defaultValue: 50, min: 1, max: 500 },
  { key: 'staleLeaseMinutes', envKey: 'CRON_STALE_LEASE_MINUTES', defaultValue: 10, min: 2, max: 120 },
  { key: 'uploadMaxAgeHours', envKey: 'CRON_UPLOAD_MAX_AGE_HOURS', defaultValue: 24, min: 1, max: 168 },
]);

const DIGITS_ONLY_REGEX = /^\d+$/;
const TRUE_VALUES = new Set(['true', '1', 'yes']);
const FALSE_VALUES = new Set(['false', '0', 'no']);

function sanitizeInstanceId(raw, fallback) {
  const cleaned = sanitizeSingleLine(String(raw ?? ''), 120).replace(/\s+/g, '-');
  return cleaned || fallback;
}

const DEFAULT_INSTANCE_ID = sanitizeInstanceId(
  `${process.env.RENDER_INSTANCE_ID || os.hostname() || 'node'}-${process.pid}-${crypto
    .randomUUID()
    .slice(0, 8)}`,
  `node-${process.pid}-${crypto.randomUUID().slice(0, 8)}`
);

/**
 * Strictly parse boolean environment values ('true'|'1'|'yes' / 'false'|'0'|'no').
 */
function parseBooleanEnv(value, fallback = false, name = 'boolean option') {
  if (value === undefined || value === null) {
    return Boolean(fallback);
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '') {
    return Boolean(fallback);
  }
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  throw new Error(`${name} must be one of true, false, 1, 0, yes, or no.`);
}

/**
 * Check whether a string is a valid IANA timezone identifier.
 */
function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string') return false;
  const trimmed = timeZone.trim();
  if (!trimmed || trimmed.length > 100) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function isValidCronExpression(expression) {
  if (typeof expression !== 'string') return false;
  const trimmed = expression.trim();
  if (!trimmed || trimmed.length > 120) return false;
  return cron.validate(trimmed);
}

function getDefaultEnabled(env) {
  const nodeEnv = typeof env?.NODE_ENV === 'string' ? env.NODE_ENV.trim().toLowerCase() : '';
  if (nodeEnv === 'production') return true;
  if (nodeEnv === 'test') return false;
  return true;
}

function parseBoundedInt(rawValue, { envKey, defaultValue, min, max }) {
  if (rawValue === undefined || rawValue === null) {
    return defaultValue;
  }
  const trimmed = String(rawValue).trim();
  if (trimmed === '') {
    return defaultValue;
  }
  if (!DIGITS_ONLY_REGEX.test(trimmed)) {
    throw new Error(`${envKey} must be an integer between ${min} and ${max}.`);
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${envKey} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

function validateParsedConfigObject(input) {
  const errors = [];

  if (typeof input.enabled !== 'boolean') {
    errors.push('enabled must be a boolean.');
  }
  if (typeof input.dryRun !== 'boolean') {
    errors.push('dryRun must be a boolean.');
  }
  if (!isValidTimeZone(input.timezone)) {
    errors.push('CRON_TIMEZONE must be a valid IANA timezone identifier.');
  }
  if (typeof input.instanceId !== 'string' || input.instanceId.trim().length === 0) {
    errors.push('CRON_INSTANCE_ID must be a non-empty string.');
  }

  for (const [name, envKey] of Object.entries(SCHEDULE_ENV_KEYS)) {
    const expr = input.schedules?.[name];
    if (!isValidCronExpression(expr)) {
      errors.push(`${envKey} must be a valid cron expression.`);
    }
  }

  for (const spec of NUMERIC_OPTIONS) {
    const val = input[spec.key];
    if (
      typeof val !== 'number' ||
      !Number.isSafeInteger(val) ||
      val < spec.min ||
      val > spec.max
    ) {
      errors.push(`${spec.envKey} must be an integer between ${spec.min} and ${spec.max}.`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, config: null };
  }

  return {
    valid: true,
    errors: [],
    config: {
      enabled: input.enabled,
      dryRun: input.dryRun,
      timezone: input.timezone.trim(),
      instanceId: sanitizeInstanceId(input.instanceId, DEFAULT_INSTANCE_ID),
      schedules: {
        dailyReminder: input.schedules.dailyReminder.trim(),
        cleanup: input.schedules.cleanup.trim(),
        statistics: input.schedules.statistics.trim(),
        healthCheck: input.schedules.healthCheck.trim(),
        maintenance: input.schedules.maintenance.trim(),
      },
      lockTtlMs: input.lockTtlMs,
      logRetentionDays: input.logRetentionDays,
      reminderRetentionDays: input.reminderRetentionDays,
      reminderMinIdleHours: input.reminderMinIdleHours,
      reminderMaxAgeDays: input.reminderMaxAgeDays,
      reminderBatchSize: input.reminderBatchSize,
      staleLeaseMinutes: input.staleLeaseMinutes,
      uploadMaxAgeHours: input.uploadMaxAgeHours,
    },
  };
}

/**
 * Validate cron configuration from either an environment map or a parsed config object.
 * Collects all validation errors without throwing and never includes secrets in the result.
 */
function validateCronConfig(envOrConfig = process.env) {
  if (!envOrConfig || typeof envOrConfig !== 'object') {
    return {
      valid: false,
      errors: ['Cron configuration input must be an object.'],
      config: null,
    };
  }

  if (envOrConfig.schedules && typeof envOrConfig.schedules === 'object') {
    return validateParsedConfigObject(envOrConfig);
  }

  const env = envOrConfig;
  const errors = [];

  let enabled = getDefaultEnabled(env);
  try {
    enabled = parseBooleanEnv(env.ENABLE_CRON_JOBS, enabled, 'ENABLE_CRON_JOBS');
  } catch (err) {
    errors.push(err.message);
  }

  let dryRun = false;
  try {
    dryRun = parseBooleanEnv(env.CRON_DRY_RUN, false, 'CRON_DRY_RUN');
  } catch (err) {
    errors.push(err.message);
  }

  const rawTimezone =
    env.CRON_TIMEZONE === undefined || env.CRON_TIMEZONE === null
      ? ''
      : String(env.CRON_TIMEZONE).trim();
  const timezone = rawTimezone || 'UTC';
  if (!isValidTimeZone(timezone)) {
    errors.push('CRON_TIMEZONE must be a valid IANA timezone identifier.');
  }

  const rawInstanceId =
    env.CRON_INSTANCE_ID === undefined || env.CRON_INSTANCE_ID === null
      ? ''
      : String(env.CRON_INSTANCE_ID).trim();
  const instanceId = rawInstanceId
    ? sanitizeInstanceId(rawInstanceId, DEFAULT_INSTANCE_ID)
    : DEFAULT_INSTANCE_ID;

  const schedules = {};
  for (const [name, envKey] of Object.entries(SCHEDULE_ENV_KEYS)) {
    const rawSchedule =
      env[envKey] === undefined || env[envKey] === null ? '' : String(env[envKey]).trim();
    const expr = rawSchedule || DEFAULT_SCHEDULES[name];
    if (!isValidCronExpression(expr)) {
      errors.push(`${envKey} must be a valid cron expression.`);
    }
    schedules[name] = expr;
  }

  const numericValues = {};
  for (const spec of NUMERIC_OPTIONS) {
    try {
      numericValues[spec.key] = parseBoundedInt(env[spec.envKey], spec);
    } catch (err) {
      errors.push(err.message);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, config: null };
  }

  return {
    valid: true,
    errors: [],
    config: {
      enabled,
      dryRun,
      timezone,
      instanceId,
      schedules,
      ...numericValues,
    },
  };
}

/**
 * Build and validate the non-secret cron scheduler configuration from env vars.
 * Throws an Error if any configured value is invalid or out of bounds.
 */
function getCronConfig(env = process.env) {
  const result = validateCronConfig(env);
  if (!result.valid) {
    throw new Error(`Invalid cron configuration: ${result.errors.join(' ')}`);
  }
  return result.config;
}

module.exports = {
  DEFAULT_SCHEDULES,
  parseBooleanEnv,
  isValidTimeZone,
  getCronConfig,
  validateCronConfig,
};
