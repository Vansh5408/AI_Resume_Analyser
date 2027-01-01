'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SCHEDULES,
  parseBooleanEnv,
  isValidTimeZone,
  getCronConfig,
  validateCronConfig,
} = require('../../utils/cronConfig');

describe('cronConfig unit tests', () => {
  it('applies environment-specific defaults for production, development, and test', () => {
    const prod = getCronConfig({ NODE_ENV: 'production' });
    assert.equal(prod.enabled, true);
    assert.equal(prod.dryRun, false);
    assert.equal(prod.timezone, 'UTC');
    assert.deepEqual(prod.schedules, DEFAULT_SCHEDULES);
    assert.equal(prod.lockTtlMs, 600000);
    assert.equal(prod.logRetentionDays, 30);
    assert.equal(prod.reminderRetentionDays, 90);
    assert.equal(prod.reminderMinIdleHours, 24);
    assert.equal(prod.reminderMaxAgeDays, 14);
    assert.equal(prod.reminderBatchSize, 50);
    assert.equal(prod.staleLeaseMinutes, 10);
    assert.equal(prod.uploadMaxAgeHours, 24);

    const dev = getCronConfig({ NODE_ENV: 'development' });
    assert.equal(dev.enabled, true);

    const unset = getCronConfig({});
    assert.equal(unset.enabled, true);

    const test = getCronConfig({ NODE_ENV: 'test' });
    assert.equal(test.enabled, false);
  });

  it('parses boolean env vars strictly and rejects invalid values', () => {
    for (const truthy of ['true', 'TRUE', ' true ', '1', 'yes', 'YeS']) {
      assert.equal(parseBooleanEnv(truthy, false, 'TEST_FLAG'), true);
    }
    for (const falsy of ['false', 'FALSE', ' false ', '0', 'no', 'No']) {
      assert.equal(parseBooleanEnv(falsy, true, 'TEST_FLAG'), false);
    }
    assert.equal(parseBooleanEnv(undefined, true, 'TEST_FLAG'), true);
    assert.equal(parseBooleanEnv(null, false, 'TEST_FLAG'), false);
    assert.equal(parseBooleanEnv('', true, 'TEST_FLAG'), true);
    assert.equal(parseBooleanEnv('   ', false, 'TEST_FLAG'), false);

    for (const bad of ['enabled', '2', 'on', 'off', 'maybe']) {
      assert.throws(() => parseBooleanEnv(bad, false, 'ENABLE_CRON_JOBS'), /ENABLE_CRON_JOBS/);
    }

    const res = validateCronConfig({
      ENABLE_CRON_JOBS: 'sometimes',
      CRON_DRY_RUN: 'nope',
    });
    assert.equal(res.valid, false);
    assert.equal(res.config, null);
    assert.equal(res.errors.length, 2);
    assert.match(res.errors[0], /ENABLE_CRON_JOBS/);
    assert.match(res.errors[1], /CRON_DRY_RUN/);
  });

  it('validates IANA timezones accurately', () => {
    for (const tz of ['UTC', 'America/New_York', 'Asia/Kolkata', 'Europe/London']) {
      assert.equal(isValidTimeZone(tz), true, `expected ${tz} to be valid`);
    }
    for (const badTz of ['Mars/Phobos', 'Invalid/Zone', '', '   ', null, 123, 'A'.repeat(101)]) {
      assert.equal(isValidTimeZone(badTz), false, `expected ${String(badTz)} to be invalid`);
    }

    const res = validateCronConfig({ CRON_TIMEZONE: 'Mars/Phobos' });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => /CRON_TIMEZONE/.test(e)));
    assert.throws(() => getCronConfig({ CRON_TIMEZONE: 'Mars/Phobos' }), /CRON_TIMEZONE/);
  });

  it('accepts schedule overrides and rejects invalid cron expressions', () => {
    const valid = getCronConfig({
      CRON_DAILY_REMINDER_SCHEDULE: '30 8 * * 1-5',
      CRON_HEALTH_CHECK_SCHEDULE: '*/5 * * * *',
    });
    assert.equal(valid.schedules.dailyReminder, '30 8 * * 1-5');
    assert.equal(valid.schedules.healthCheck, '*/5 * * * *');
    assert.equal(valid.schedules.cleanup, DEFAULT_SCHEDULES.cleanup);
    assert.equal(valid.schedules.statistics, DEFAULT_SCHEDULES.statistics);
    assert.equal(valid.schedules.maintenance, DEFAULT_SCHEDULES.maintenance);

    const invalid = validateCronConfig({
      CRON_DAILY_REMINDER_SCHEDULE: '99 9 * * *',
      CRON_CLEANUP_SCHEDULE: 'not a cron',
      CRON_STATISTICS_SCHEDULE: '* * * *',
      CRON_HEALTH_CHECK_SCHEDULE: `*/5 * * * * ${' '.repeat(115)}`,
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.some((e) => /CRON_DAILY_REMINDER_SCHEDULE/.test(e)));
    assert.ok(invalid.errors.some((e) => /CRON_CLEANUP_SCHEDULE/.test(e)));
    assert.ok(invalid.errors.some((e) => /CRON_STATISTICS_SCHEDULE/.test(e)));
    assert.throws(() => getCronConfig({ CRON_MAINTENANCE_SCHEDULE: '61 * * * *' }), /CRON_MAINTENANCE_SCHEDULE/);
  });

  it('enforces bounds on all numeric configuration knobs', () => {
    const specs = [
      { key: 'lockTtlMs', envKey: 'CRON_LOCK_TTL_MS', min: 30000, max: 3600000 },
      { key: 'logRetentionDays', envKey: 'CRON_LOG_RETENTION_DAYS', min: 1, max: 365 },
      { key: 'reminderRetentionDays', envKey: 'CRON_REMINDER_RETENTION_DAYS', min: 7, max: 365 },
      { key: 'reminderMinIdleHours', envKey: 'CRON_REMINDER_MIN_IDLE_HOURS', min: 1, max: 168 },
      { key: 'reminderMaxAgeDays', envKey: 'CRON_REMINDER_MAX_AGE_DAYS', min: 1, max: 90 },
      { key: 'reminderBatchSize', envKey: 'CRON_REMINDER_BATCH_SIZE', min: 1, max: 500 },
      { key: 'staleLeaseMinutes', envKey: 'CRON_STALE_LEASE_MINUTES', min: 2, max: 120 },
      { key: 'uploadMaxAgeHours', envKey: 'CRON_UPLOAD_MAX_AGE_HOURS', min: 1, max: 168 },
    ];

    for (const spec of specs) {
      assert.equal(getCronConfig({ [spec.envKey]: String(spec.min) })[spec.key], spec.min);
      assert.equal(getCronConfig({ [spec.envKey]: String(spec.max) })[spec.key], spec.max);

      for (const bad of [String(spec.min - 1), String(spec.max + 1), '-5', '12.5', 'abc']) {
        const res = validateCronConfig({ [spec.envKey]: bad });
        assert.equal(res.valid, false, `${spec.envKey}=${bad} should fail`);
        assert.ok(res.errors.some((e) => e.includes(spec.envKey)));
      }
    }
  });

  it('keeps default instanceId stable and sanitizes explicit CRON_INSTANCE_ID', () => {
    const first = getCronConfig({});
    const second = getCronConfig({});
    assert.ok(first.instanceId.length > 0);
    assert.equal(first.instanceId, second.instanceId);

    const custom = getCronConfig({ CRON_INSTANCE_ID: '  worker\nnode 01\x1b[31m  ' });
    assert.equal(custom.instanceId, 'worker-node-01');
  });

  it('validates parsed config objects and rejects non-object input', () => {
    assert.equal(validateCronConfig(null).valid, false);

    const parsed = getCronConfig({ NODE_ENV: 'production' });
    const ok = validateCronConfig(parsed);
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.config, parsed);

    const bad = validateCronConfig({
      ...parsed,
      enabled: 'true',
      timezone: 'Bad/TZ',
      instanceId: '',
      lockTtlMs: 100,
      schedules: { ...parsed.schedules, cleanup: 'bad' },
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 5);
  });

  it('never leaks secrets from env in returned config or validation errors', () => {
    const envWithSecrets = {
      NODE_ENV: 'production',
      BREVO_API_KEY: 'xkeysib-supersecretvalue123456',
      OPENAI_API_KEY: 'sk-supersecretvalue123456',
      JWT_SECRET: 'jwt-super-secret-value-abcdef',
      UNSUBSCRIBE_SECRET: 'unsub-super-secret-value-xyz',
      MONGODB_URI: 'mongodb+srv://admin:pass@cluster.example.net/prod',
    };
    const serialized = JSON.stringify(getCronConfig(envWithSecrets));
    for (const secret of [
      envWithSecrets.BREVO_API_KEY,
      envWithSecrets.OPENAI_API_KEY,
      envWithSecrets.JWT_SECRET,
      envWithSecrets.UNSUBSCRIBE_SECRET,
      envWithSecrets.MONGODB_URI,
      'BREVO_API_KEY',
      'OPENAI_API_KEY',
      'JWT_SECRET',
      'UNSUBSCRIBE_SECRET',
      'MONGODB_URI',
    ]) {
      assert.equal(serialized.includes(secret), false, `config leaked ${secret}`);
    }
  });
});
