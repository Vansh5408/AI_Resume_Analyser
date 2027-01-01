const crypto = require('crypto');
const cron = require('node-cron');
const defaultMongoose = require('mongoose');
const { getJobs, JOB_NAMES } = require('../jobs');
const { validateCronConfig } = require('../utils/cronConfig');
const { logJobEvent, redactForLog } = require('../utils/jobLogger');

const DEFAULT_STOP_TIMEOUT_MS = 15000;
const MIN_RENEW_INTERVAL_MS = 10000;
const MAX_OWNER_ID_LENGTH = 160;
const MAX_RUN_ID_LENGTH = 120;
const MAX_ERROR_CODE_LENGTH = 100;
const MAX_ERROR_MESSAGE_LENGTH = 500;
const MAX_SKIP_REASON_LENGTH = 200;

function sanitizeText(value, maxLength, fallback = '') {
  const redacted = redactForLog(value);
  const str = typeof redacted === 'string' ? redacted : JSON.stringify(redacted ?? fallback);
  const trimmed = String(str ?? fallback).replace(/[\r\n\t]+/g, ' ').trim();
  return (trimmed || fallback).slice(0, maxLength);
}

function sanitizeErrorCode(err) {
  if (err && typeof err.code === 'string' && err.code.trim()) {
    return sanitizeText(err.code, MAX_ERROR_CODE_LENGTH, 'JOB_ERROR');
  }
  if (err && typeof err.code === 'number' && Number.isFinite(err.code)) {
    return sanitizeText(String(err.code), MAX_ERROR_CODE_LENGTH, 'JOB_ERROR');
  }
  if (err && typeof err.name === 'string' && err.name.trim()) {
    return sanitizeText(err.name, MAX_ERROR_CODE_LENGTH, 'JOB_ERROR');
  }
  return 'JOB_ERROR';
}

function sanitizeErrorMessage(err) {
  const raw = err && typeof err === 'object' && 'message' in err ? err.message : err;
  return sanitizeText(raw || 'Job execution failed', MAX_ERROR_MESSAGE_LENGTH, 'Job execution failed');
}

function sanitizeSkipReason(reason) {
  return sanitizeText(reason || 'skipped', MAX_SKIP_REASON_LENGTH, 'skipped');
}

function sanitizeSummary(raw) {
  if (raw === null || raw === undefined) return {};
  const redacted = redactForLog(raw);
  if (redacted && typeof redacted === 'object' && !Array.isArray(redacted)) {
    return redacted;
  }
  return { value: redacted };
}

function buildRunId(jobName) {
  const safeJob = String(jobName || 'job').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'job';
  return `${safeJob}-${crypto.randomUUID()}`.slice(0, MAX_RUN_ID_LENGTH);
}

function buildOwnerId(instanceId, runId) {
  const maxPrefix = Math.max(1, MAX_OWNER_ID_LENGTH - 1 - runId.length);
  const prefix = String(instanceId || 'node').slice(0, maxPrefix);
  return `${prefix}:${runId}`;
}

function resolveNow(rawNow, fallback) {
  if (rawNow instanceof Date && !Number.isNaN(rawNow.getTime())) {
    return rawNow;
  }
  if (typeof rawNow === 'string' || typeof rawNow === 'number') {
    const parsed = new Date(rawNow);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}

function isDuplicateKeyError(err) {
  return Boolean(err && (err.code === 11000 || err.codeName === 'DuplicateKey'));
}

function buildScopedLogger(emitLog, { job, runId, instanceId }) {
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
        base.meta =
          Object.keys(extraMeta).length > 0 ? { ...extraMeta, value: extra.meta } : extra.meta;
      } else if (Object.keys(extraMeta).length > 0) {
        base.meta = extraMeta;
      }
    }

    return emitLog(base);
  };

  return {
    info: (event, message, extra) => emit('info', event, message, extra),
    warn: (event, message, extra) => emit('warn', event, message, extra),
    error: (event, message, extra) => emit('error', event, message, extra),
  };
}

function validateJobModule(job) {
  return Boolean(
    job &&
      typeof job === 'object' &&
      typeof job.name === 'string' &&
      job.name.trim().length > 0 &&
      typeof job.scheduleKey === 'string' &&
      job.scheduleKey.trim().length > 0 &&
      typeof job.run === 'function'
  );
}

/**
 * Create an isolated cron scheduler service instance with dependency injection for testing.
 */
function createCronService({ jobs, env, models, loggerFn } = {}) {
  const getEnv = () => env || process.env;
  const emitLog = (payload) => {
    const fn = typeof loggerFn === 'function' ? loggerFn : logJobEvent;
    try {
      return fn({
        ...payload,
        ...(payload?.meta !== undefined ? { meta: redactForLog(payload.meta) } : {}),
      });
    } catch {
      return null;
    }
  };

  let started = false;
  let stopping = false;
  let activeConfig = null;
  let lastConfigError = null;
  let lastHealth = null;
  let stoppingPromise = null;

  const tasks = new Map();
  const runningJobs = new Map();
  const lastRuns = new Map();
  let registeredJobs = Array.isArray(jobs) ? jobs : null;

  const resolveJobs = () => {
    if (Array.isArray(jobs)) {
      registeredJobs = jobs;
      return jobs;
    }
    const loaded = getJobs();
    registeredJobs = loaded;
    return loaded;
  };

  const getModels = () => {
    const JobLock = models?.JobLock || require('../models/JobLock');
    const JobExecutionLog = models?.JobExecutionLog || require('../models/JobExecutionLog');
    const mongooseRef = models?.mongoose || defaultMongoose;
    return { JobLock, JobExecutionLog, mongooseRef };
  };

  const isDbConnected = (mongooseRef) => {
    try {
      return mongooseRef?.connection?.readyState === 1;
    } catch {
      return false;
    }
  };

  async function acquireLock(JobLock, { jobName, runOwnerId, now, lockTtlMs }) {
    const expiresAt = new Date(now.getTime() + lockTtlMs);
    try {
      const doc = await JobLock.findOneAndUpdate(
        {
          jobName,
          $or: [{ ownerId: null }, { expiresAt: null }, { expiresAt: { $lte: now } }],
        },
        {
          $set: {
            ownerId: runOwnerId,
            lockedAt: now,
            expiresAt,
            lastStartedAt: now,
            lastStatus: 'running',
            lastError: null,
          },
          $inc: { runCount: 1 },
          $setOnInsert: {
            failureCount: 0,
          },
        },
        {
          new: true,
          upsert: true,
        }
      );

      if (!doc || doc.ownerId !== runOwnerId) {
        return { acquired: false, reason: 'lock_held' };
      }
      return { acquired: true, expiresAt };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return { acquired: false, reason: 'lock_held' };
      }
      throw err;
    }
  }

  async function renewLock(JobLock, { jobName, runOwnerId, lockTtlMs }) {
    const nextExpiresAt = new Date(Date.now() + lockTtlMs);
    const renewed = await JobLock.findOneAndUpdate(
      { jobName, ownerId: runOwnerId },
      { $set: { expiresAt: nextExpiresAt } },
      { new: true }
    );
    return Boolean(renewed);
  }

  async function releaseLock(JobLock, mongooseRef, { jobName, runOwnerId, finishedAt, durationMs, status, errorMessage }, logger) {
    if (!isDbConnected(mongooseRef)) {
      return;
    }
    try {
      const update = {
        $set: {
          ownerId: null,
          lockedAt: null,
          expiresAt: null,
          lastFinishedAt: finishedAt,
          lastDurationMs: durationMs,
          lastStatus: status,
          lastError: status === 'failed' ? errorMessage : null,
        },
      };
      if (status === 'failed') {
        update.$inc = { failureCount: 1 };
      }
      await JobLock.findOneAndUpdate({ jobName, ownerId: runOwnerId }, update);
    } catch (err) {
      logger.warn('job_lock_release_error', 'Failed to release distributed job lock.', {
        errorCode: sanitizeErrorCode(err),
        errorMessage: sanitizeErrorMessage(err),
      });
    }
  }

  async function persistExecutionLog(JobExecutionLog, mongooseRef, record, logger) {
    if (!isDbConnected(mongooseRef)) {
      return;
    }
    try {
      await JobExecutionLog.create(record);
    } catch (err) {
      logger.warn('job_execution_log_error', 'Failed to persist job execution log.', {
        errorCode: sanitizeErrorCode(err),
        errorMessage: sanitizeErrorMessage(err),
      });
    }
  }

  function updateLastHealth(result) {
    if (result.status === 'failed') {
      lastHealth = {
        checkedAt: result.finishedAt,
        status: 'unhealthy',
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
        runId: result.runId,
      };
      return;
    }
    if (result.status === 'skipped') {
      return;
    }
    lastHealth = {
      checkedAt: result.finishedAt,
      status: typeof result.summary?.status === 'string' ? result.summary.status : 'ok',
      summary: result.summary,
      durationMs: result.durationMs,
      runId: result.runId,
    };
  }

  function buildResult({
    jobName,
    runId,
    instanceId,
    trigger,
    dryRun,
    status,
    skipReason = null,
    startedAt,
    finishedAt,
    summary = {},
    errorCode = null,
    errorMessage = null,
  }) {
    const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());
    return {
      jobName,
      runId,
      instanceId,
      trigger,
      dryRun,
      status,
      skipReason,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs,
      summary,
      errorCode,
      errorMessage,
    };
  }

  function recordLastRun(result) {
    lastRuns.set(result.jobName, {
      runId: result.runId,
      status: result.status,
      trigger: result.trigger,
      dryRun: result.dryRun,
      skipReason: result.skipReason,
      startedAt: result.startedAt,
      finishedAt: result.finishedAt,
      durationMs: result.durationMs,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
    });
  }

  function executeJob(job, options = {}) {
    const trigger = options.trigger === 'schedule' ? 'schedule' : 'manual';
    const startedAt = new Date();
    const runId = buildRunId(job.name);

    let config = activeConfig;
    if (options.env || !config) {
      const validation = validateCronConfig(options.env || getEnv());
      if (!validation.valid) {
        const errors = validation.errors.map((e) => sanitizeText(e, 200));
        const finishedAt = new Date();
        const instanceId = activeConfig?.instanceId || 'unknown';
        const logger = buildScopedLogger(emitLog, { job: job.name, runId, instanceId });
        const errorMessage = sanitizeText(`Invalid cron configuration: ${errors.join(' ')}`, MAX_ERROR_MESSAGE_LENGTH);
        logger.error('job_invalid_config', errorMessage, { errors });
        const result = buildResult({
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          dryRun: Boolean(options.dryRun),
          status: 'failed',
          startedAt,
          finishedAt,
          errorCode: 'INVALID_CONFIG',
          errorMessage,
        });
        recordLastRun(result);
        return Promise.resolve(result);
      }
      config = validation.config;
    }

    const instanceId = config.instanceId;
    const dryRun = typeof options.dryRun === 'boolean' ? options.dryRun : config.dryRun;
    const logger = buildScopedLogger(emitLog, { job: job.name, runId, instanceId });

    if (stopping && trigger === 'schedule') {
      const finishedAt = new Date();
      logger.info('job_skipped', 'Skipped scheduled execution during shutdown.', {
        status: 'skipped',
        skipReason: 'shutting_down',
      });
      return Promise.resolve(
        buildResult({
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          dryRun,
          status: 'skipped',
          skipReason: 'shutting_down',
          startedAt,
          finishedAt,
        })
      );
    }

    if (runningJobs.has(job.name)) {
      const finishedAt = new Date();
      const skipResult = buildResult({
        jobName: job.name,
        runId,
        instanceId,
        trigger,
        dryRun,
        status: 'skipped',
        skipReason: 'already_running',
        startedAt,
        finishedAt,
      });
      logger.warn('job_skipped', 'Skipped overlapping in-process job execution.', {
        status: 'skipped',
        skipReason: 'already_running',
      });
      const { JobExecutionLog, mongooseRef } = getModels();
      return persistExecutionLog(
        JobExecutionLog,
        mongooseRef,
        {
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          status: 'skipped',
          skipReason: 'already_running',
          startedAt,
          finishedAt,
          durationMs: skipResult.durationMs,
          summary: {},
          errorCode: null,
          errorMessage: null,
        },
        logger
      ).then(() => skipResult);
    }

    const runPromise = (async () => {
      const { JobLock, JobExecutionLog, mongooseRef } = getModels();
      const isHealthCheck = job.name === 'healthCheck';
      const dbConnected = isDbConnected(mongooseRef);
      const runOwnerId = buildOwnerId(instanceId, runId);

      if (!dbConnected && !isHealthCheck) {
        const finishedAt = new Date();
        const result = buildResult({
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          dryRun,
          status: 'skipped',
          skipReason: 'db_disconnected',
          startedAt,
          finishedAt,
        });
        logger.warn('job_skipped', 'Skipped job because MongoDB is disconnected.', {
          status: 'skipped',
          skipReason: 'db_disconnected',
        });
        recordLastRun(result);
        return result;
      }

      let lockAcquired = false;
      let lockLost = false;
      let renewTimer = null;
      let renewing = false;
      let finished = false;

      let status = 'failed';
      let skipReason = null;
      let summary = {};
      let errorCode = null;
      let errorMessage = null;

      try {
        if (dbConnected) {
          try {
            const lockResult = await acquireLock(JobLock, {
              jobName: job.name,
              runOwnerId,
              now: startedAt,
              lockTtlMs: config.lockTtlMs,
            });
            if (!lockResult.acquired) {
              const finishedAt = new Date();
              status = 'skipped';
              skipReason = lockResult.reason || 'lock_held';
              const result = buildResult({
                jobName: job.name,
                runId,
                instanceId,
                trigger,
                dryRun,
                status,
                skipReason,
                startedAt,
                finishedAt,
              });
              logger.info('job_skipped', 'Skipped job because distributed lock is held.', {
                status: 'skipped',
                skipReason,
              });
              await persistExecutionLog(
                JobExecutionLog,
                mongooseRef,
                {
                  jobName: job.name,
                  runId,
                  instanceId,
                  trigger,
                  status,
                  skipReason,
                  startedAt,
                  finishedAt,
                  durationMs: result.durationMs,
                  summary: {},
                  errorCode: null,
                  errorMessage: null,
                },
                logger
              );
              recordLastRun(result);
              return result;
            }
            lockAcquired = true;
          } catch (lockErr) {
            if (!isHealthCheck) {
              const finishedAt = new Date();
              errorCode = 'LOCK_ACQUIRE_ERROR';
              errorMessage = sanitizeErrorMessage(lockErr);
              const result = buildResult({
                jobName: job.name,
                runId,
                instanceId,
                trigger,
                dryRun,
                status: 'failed',
                startedAt,
                finishedAt,
                errorCode,
                errorMessage,
              });
              logger.error('job_lock_acquire_error', 'Failed to acquire distributed job lock.', {
                status: 'failed',
                errorCode,
                errorMessage,
              });
              await persistExecutionLog(
                JobExecutionLog,
                mongooseRef,
                {
                  jobName: job.name,
                  runId,
                  instanceId,
                  trigger,
                  status: 'failed',
                  skipReason: null,
                  startedAt,
                  finishedAt,
                  durationMs: result.durationMs,
                  summary: {},
                  errorCode,
                  errorMessage,
                },
                logger
              );
              recordLastRun(result);
              return result;
            }
            logger.warn(
              'job_lock_acquire_error',
              'Proceeding with healthCheck without lock due to lock error.',
              {
                errorCode: sanitizeErrorCode(lockErr),
                errorMessage: sanitizeErrorMessage(lockErr),
              }
            );
          }
        } else {
          logger.warn(
            'job_running_unlocked',
            'Running healthCheck without distributed lock because MongoDB is disconnected.'
          );
        }

        if (lockAcquired) {
          const renewIntervalMs = Math.max(
            MIN_RENEW_INTERVAL_MS,
            Math.floor(config.lockTtlMs / 3)
          );
          renewTimer = setInterval(() => {
            if (finished || lockLost || renewing || !isDbConnected(mongooseRef)) {
              return;
            }
            renewing = true;
            renewLock(JobLock, {
              jobName: job.name,
              runOwnerId,
              lockTtlMs: config.lockTtlMs,
            })
              .then((ok) => {
                if (!ok && !finished) {
                  lockLost = true;
                  logger.warn('job_lock_lost', 'Distributed lock lease was lost during renewal.');
                }
              })
              .catch((err) => {
                if (!finished) {
                  logger.warn('job_lock_renew_error', 'Failed to renew distributed job lock.', {
                    errorCode: sanitizeErrorCode(err),
                    errorMessage: sanitizeErrorMessage(err),
                  });
                }
              })
              .finally(() => {
                renewing = false;
              });
          }, renewIntervalMs);
          renewTimer.unref?.();
        }

        const effectiveNow = resolveNow(options.now, startedAt);
        const ctx = {
          runId,
          instanceId,
          trigger,
          startedAt,
          now: effectiveNow,
          config,
          logger,
          dryRun,
          options,
        };

        logger.info('job_started', `Started job ${job.name}.`, {
          trigger,
          dryRun,
          locked: lockAcquired,
        });

        const rawResult = await job.run(ctx);
        if (
          rawResult &&
          typeof rawResult === 'object' &&
          (rawResult.skipped === true || rawResult.status === 'skipped')
        ) {
          status = 'skipped';
          skipReason = sanitizeSkipReason(rawResult.reason || rawResult.skipReason || 'job_skipped');
          summary = sanitizeSummary(rawResult);
        } else if (rawResult && typeof rawResult === 'object' && rawResult.status === 'failed') {
          status = 'failed';
          skipReason = null;
          errorCode = sanitizeText(rawResult.errorCode || 'job_reported_failure', MAX_ERROR_CODE_LENGTH, 'job_reported_failure');
          errorMessage = sanitizeText(
            rawResult.reason || rawResult.errorMessage || 'job_reported_failure',
            MAX_ERROR_MESSAGE_LENGTH,
            'job_reported_failure'
          );
          summary = sanitizeSummary(rawResult);
        } else {
          status = 'succeeded';
          skipReason = null;
          summary = sanitizeSummary(rawResult);
        }
      } catch (err) {
        status = 'failed';
        errorCode = sanitizeErrorCode(err);
        errorMessage = sanitizeErrorMessage(err);
        summary = {};
      } finally {
        finished = true;
        if (renewTimer) {
          clearInterval(renewTimer);
          renewTimer = null;
        }
      }

      const finishedAt = new Date();
      const result = buildResult({
        jobName: job.name,
        runId,
        instanceId,
        trigger,
        dryRun,
        status,
        skipReason,
        startedAt,
        finishedAt,
        summary,
        errorCode,
        errorMessage,
      });

      if (lockAcquired) {
        await releaseLock(
          JobLock,
          mongooseRef,
          {
            jobName: job.name,
            runOwnerId,
            finishedAt,
            durationMs: result.durationMs,
            status: result.status,
            errorMessage: result.errorMessage,
          },
          logger
        );
      }

      await persistExecutionLog(
        JobExecutionLog,
        mongooseRef,
        {
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          status: result.status,
          skipReason: result.skipReason,
          startedAt,
          finishedAt,
          durationMs: result.durationMs,
          summary: result.summary,
          errorCode: result.errorCode,
          errorMessage: result.errorMessage,
        },
        logger
      );

      recordLastRun(result);
      if (isHealthCheck) {
        updateLastHealth(result);
      }

      if (result.status === 'failed') {
        logger.error('job_failed', `Job ${job.name} failed: ${result.errorMessage}`, {
          status: 'failed',
          durationMs: result.durationMs,
          errorCode: result.errorCode,
        });
      } else if (result.status === 'skipped') {
        logger.info('job_skipped', `Job ${job.name} skipped: ${result.skipReason}`, {
          status: 'skipped',
          durationMs: result.durationMs,
          skipReason: result.skipReason,
        });
      } else {
        logger.info('job_succeeded', `Job ${job.name} completed successfully.`, {
          status: 'succeeded',
          durationMs: result.durationMs,
          summary: result.summary,
        });
      }

      return result;
    })();

    const wrappedPromise = runPromise
      .catch((unexpectedErr) => {
        const finishedAt = new Date();
        const errorCode = sanitizeErrorCode(unexpectedErr);
        const errorMessage = sanitizeErrorMessage(unexpectedErr);
        logger.error('job_unexpected_error', `Unexpected scheduler error in ${job.name}.`, {
          status: 'failed',
          errorCode,
          errorMessage,
        });
        const fallbackResult = buildResult({
          jobName: job.name,
          runId,
          instanceId,
          trigger,
          dryRun,
          status: 'failed',
          startedAt,
          finishedAt,
          errorCode,
          errorMessage,
        });
        recordLastRun(fallbackResult);
        return fallbackResult;
      })
      .finally(() => {
        runningJobs.delete(job.name);
      });

    runningJobs.set(job.name, {
      runId,
      promise: wrappedPromise,
      startedAt,
      trigger,
    });

    return wrappedPromise;
  }

  function start() {
    if (started) {
      return {
        started: true,
        alreadyStarted: true,
        jobCount: tasks.size,
        timezone: activeConfig?.timezone || null,
        instanceId: activeConfig?.instanceId || null,
        dryRun: activeConfig?.dryRun || false,
      };
    }

    const validation = validateCronConfig(getEnv());
    if (!validation.valid) {
      lastConfigError = validation.errors.map((e) => sanitizeText(e, 200));
      activeConfig = null;
      emitLog({
        level: 'error',
        job: 'scheduler',
        runId: null,
        instanceId: null,
        event: 'cron_invalid_config',
        message: 'Cron scheduler not started due to invalid configuration.',
        meta: { errors: lastConfigError },
      });
      return {
        started: false,
        reason: 'invalid_config',
        errors: lastConfigError,
      };
    }

    const config = validation.config;
    activeConfig = config;
    lastConfigError = null;

    if (!config.enabled) {
      emitLog({
        level: 'info',
        job: 'scheduler',
        runId: null,
        instanceId: config.instanceId,
        event: 'cron_disabled',
        message: 'Cron scheduler is disabled via ENABLE_CRON_JOBS.',
        meta: { enabled: false, timezone: config.timezone, dryRun: config.dryRun },
      });
      return {
        started: false,
        reason: 'disabled',
        instanceId: config.instanceId,
        timezone: config.timezone,
        dryRun: config.dryRun,
      };
    }

    const created = [];
    try {
      const jobList = resolveJobs();
      const seenNames = new Set();

      for (const job of jobList) {
        if (!validateJobModule(job)) {
          throw new Error('Encountered invalid cron job module definition.');
        }
        if (seenNames.has(job.name)) {
          throw new Error(`Duplicate cron job name: ${job.name}`);
        }
        seenNames.add(job.name);

        const expr = config.schedules[job.scheduleKey];
        if (!expr) {
          throw new Error(`Missing schedule for job "${job.name}" (key "${job.scheduleKey}").`);
        }

        const task = cron.schedule(
          expr,
          () => {
            executeJob(job, { trigger: 'schedule' }).catch(() => {
              // Error already handled and logged inside executeJob.
            });
          },
          {
            timezone: config.timezone,
            name: job.name,
            noOverlap: true,
          }
        );

        created.push({
          name: job.name,
          entry: {
            task,
            schedule: expr,
            description: typeof job.description === 'string' ? job.description : '',
          },
        });
      }

      for (const item of created) {
        tasks.set(item.name, item.entry);
      }
      started = true;
      stopping = false;

      emitLog({
        level: 'info',
        job: 'scheduler',
        runId: null,
        instanceId: config.instanceId,
        event: 'cron_started',
        message: `Cron scheduler started with ${tasks.size} jobs.`,
        meta: {
          jobCount: tasks.size,
          timezone: config.timezone,
          dryRun: config.dryRun,
          jobs: created.map((item) => ({
            name: item.name,
            schedule: item.entry.schedule,
          })),
        },
      });

      return {
        started: true,
        jobCount: tasks.size,
        timezone: config.timezone,
        instanceId: config.instanceId,
        dryRun: config.dryRun,
      };
    } catch (err) {
      for (const item of created) {
        try {
          item.entry.task.destroy();
        } catch {
          // Ignore cleanup errors during rollback.
        }
      }
      tasks.clear();
      started = false;
      const errorMessage = sanitizeErrorMessage(err);
      emitLog({
        level: 'error',
        job: 'scheduler',
        runId: null,
        instanceId: config.instanceId,
        event: 'cron_start_failed',
        message: `Failed to start cron scheduler: ${errorMessage}`,
        meta: { errorCode: sanitizeErrorCode(err) },
      });
      return {
        started: false,
        reason: 'start_failed',
        errors: [errorMessage],
      };
    }
  }

  async function stop(timeoutMs = DEFAULT_STOP_TIMEOUT_MS) {
    if (stoppingPromise) {
      return stoppingPromise;
    }

    if (!started && tasks.size === 0 && runningJobs.size === 0) {
      return {
        stopped: true,
        alreadyStopped: true,
        drained: true,
        timedOut: false,
        pendingJobs: [],
      };
    }

    stopping = true;
    const waitMs =
      typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs >= 0
        ? timeoutMs
        : DEFAULT_STOP_TIMEOUT_MS;

    stoppingPromise = (async () => {
      for (const entry of tasks.values()) {
        try {
          entry.task.destroy();
        } catch {
          // Ignore individual destroy errors during shutdown.
        }
      }
      tasks.clear();
      started = false;

      const activePromises = Array.from(runningJobs.values()).map((entry) => entry.promise);
      let timedOut = false;

      if (activePromises.length > 0) {
        let timer = null;
        try {
          const outcome = await Promise.race([
            Promise.allSettled(activePromises).then(() => 'drained'),
            new Promise((resolve) => {
              // Keep the drain timer referenced until settled (cleared in finally) so shutdown
              // finishes resolving and releasing DB state instead of exiting mid-drain.
              timer = setTimeout(() => resolve('timeout'), waitMs);
            }),
          ]);
          timedOut = outcome === 'timeout';
        } finally {
          if (timer) clearTimeout(timer);
        }
      }

      const pendingJobs = Array.from(runningJobs.keys());
      const drained = !timedOut && pendingJobs.length === 0;

      emitLog({
        level: timedOut ? 'warn' : 'info',
        job: 'scheduler',
        runId: null,
        instanceId: activeConfig?.instanceId || null,
        event: 'cron_stopped',
        message: timedOut
          ? 'Cron scheduler stopped with in-flight jobs still running after timeout.'
          : 'Cron scheduler stopped cleanly.',
        meta: {
          drained,
          timedOut,
          pendingJobs,
        },
      });

      return {
        stopped: true,
        drained,
        timedOut,
        pendingJobs,
      };
    })().finally(() => {
      stopping = false;
      stoppingPromise = null;
    });

    return stoppingPromise;
  }

  async function runJobNow(jobName, options = {}) {
    const trigger = options?.trigger === 'schedule' ? 'schedule' : 'manual';
    const startedAt = new Date();

    if (typeof jobName !== 'string' || !jobName.trim()) {
      return buildResult({
        jobName: String(jobName ?? ''),
        runId: buildRunId('unknown'),
        instanceId: activeConfig?.instanceId || 'unknown',
        trigger,
        dryRun: Boolean(options?.dryRun),
        status: 'failed',
        startedAt,
        finishedAt: new Date(),
        errorCode: 'UNKNOWN_JOB',
        errorMessage: 'Job name must be a non-empty string.',
      });
    }

    let jobList;
    try {
      jobList = registeredJobs || resolveJobs();
    } catch (err) {
      return buildResult({
        jobName: jobName.trim(),
        runId: buildRunId(jobName.trim()),
        instanceId: activeConfig?.instanceId || 'unknown',
        trigger,
        dryRun: Boolean(options?.dryRun),
        status: 'failed',
        startedAt,
        finishedAt: new Date(),
        errorCode: 'JOB_LOAD_ERROR',
        errorMessage: sanitizeErrorMessage(err),
      });
    }

    const target = jobList.find((j) => j && j.name === jobName.trim());
    if (!target) {
      return buildResult({
        jobName: jobName.trim(),
        runId: buildRunId(jobName.trim()),
        instanceId: activeConfig?.instanceId || 'unknown',
        trigger,
        dryRun: Boolean(options?.dryRun),
        status: 'failed',
        startedAt,
        finishedAt: new Date(),
        errorCode: 'UNKNOWN_JOB',
        errorMessage: `Unknown job "${sanitizeText(jobName, 80)}". Valid jobs: ${JOB_NAMES.join(', ')}.`,
      });
    }

    return executeJob(target, { ...options, trigger });
  }

  function getStatus() {
    let config = activeConfig;
    if (!config) {
      const validation = validateCronConfig(getEnv());
      if (validation.valid) {
        config = validation.config;
      }
    }

    const jobNames = [];
    const seen = new Set();
    for (const name of tasks.keys()) {
      seen.add(name);
      jobNames.push(name);
    }
    if (Array.isArray(registeredJobs)) {
      for (const job of registeredJobs) {
        if (job?.name && !seen.has(job.name)) {
          seen.add(job.name);
          jobNames.push(job.name);
        }
      }
    }
    for (const name of JOB_NAMES) {
      if (!seen.has(name) && !Array.isArray(jobs)) {
        seen.add(name);
        jobNames.push(name);
      }
    }

    const jobSnapshots = jobNames.map((name) => {
      const scheduled = tasks.get(name);
      const jobMeta = Array.isArray(registeredJobs)
        ? registeredJobs.find((j) => j && j.name === name)
        : null;
      const schedule =
        scheduled?.schedule ||
        (jobMeta?.scheduleKey && config?.schedules?.[jobMeta.scheduleKey]) ||
        config?.schedules?.[name] ||
        null;
      const description =
        scheduled?.description ||
        (typeof jobMeta?.description === 'string' ? jobMeta.description : '');

      let status = 'stopped';
      let nextRun = null;
      if (scheduled) {
        try {
          status = String(scheduled.task.getStatus?.() || 'idle');
        } catch {
          status = 'unknown';
        }
        try {
          const next = scheduled.task.getNextRun?.();
          nextRun = next instanceof Date && !Number.isNaN(next.getTime()) ? next.toISOString() : null;
        } catch {
          nextRun = null;
        }
      }

      return {
        name,
        schedule,
        description,
        status,
        nextRun,
        lastRun: lastRuns.get(name) || null,
      };
    });

    return {
      started,
      enabled: config ? config.enabled : false,
      timezone: config ? config.timezone : null,
      instanceId: config ? config.instanceId : null,
      dryRun: config ? config.dryRun : false,
      runningJobs: Array.from(runningJobs.keys()),
      jobs: jobSnapshots,
      lastHealth,
      ...(lastConfigError ? { configErrors: [...lastConfigError] } : {}),
    };
  }

  return {
    start,
    stop,
    runJobNow,
    getStatus,
  };
}

const defaultService = createCronService();

module.exports = {
  createCronService,
  startCronService: () => defaultService.start(),
  stopCronService: (timeoutMs) => defaultService.stop(timeoutMs),
  runJobNow: (jobName, options) => defaultService.runJobNow(jobName, options),
  getCronStatus: () => defaultService.getStatus(),
};
