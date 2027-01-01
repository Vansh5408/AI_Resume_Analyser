const User = require('../models/User');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const Interview = require('../models/Interview');
const JobLock = require('../models/JobLock');
const DailyStatistic = require('../models/DailyStatistic');

const MINUTE_MS = 60 * 1000;
const DEFAULT_STALE_LEASE_MINUTES = 10;

const name = 'maintenance';
const scheduleKey = 'maintenance';
const description =
  'Clears stale AI leases, resets expired login lockouts, recovers stuck job locks, and verifies previous-day stats presence.';

function resolveNow(rawNow) {
  if (rawNow instanceof Date && !Number.isNaN(rawNow.getTime())) {
    return rawNow;
  }
  if (typeof rawNow === 'string' || typeof rawNow === 'number') {
    const parsed = new Date(rawNow);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

function resolvePositiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function getPreviousUtcDateKey(date) {
  const prevUtcDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1)
  );
  return prevUtcDay.toISOString().slice(0, 10);
}

function safeLog(logger, level, event, message, extra) {
  if (logger && typeof logger[level] === 'function') {
    logger[level](event, message, extra);
  }
}

/**
 * Perform non-destructive operational healing without deleting users, resumes, or interviews:
 * - Clear stale ResumeAnalysis.improvingAt leases
 * - Clear stale Interview.questions[].evaluatingAt leases
 * - Reset expired User login lockouts
 * - Recover expired JobLock entries stuck in 'running' (excluding maintenance itself)
 * - Check whether yesterday's UTC DailyStatistic document exists
 *
 * @param {object} [ctx]
 * @param {Date|string|number} [ctx.now]
 * @param {object} [ctx.config]
 * @param {object} [ctx.logger]
 * @param {boolean} [ctx.dryRun]
 * @returns {Promise<{
 *   clearedResumeLeases: number,
 *   clearedInterviewLeases: number,
 *   clearedExpiredLockouts: number,
 *   recoveredExpiredLocks: number,
 *   previousDayStatsPresent: boolean,
 *   dryRun: boolean
 * }>}
 */
async function run(ctx = {}) {
  const now = resolveNow(ctx.now);
  const config = ctx.config && typeof ctx.config === 'object' ? ctx.config : {};
  const logger = ctx.logger || null;
  const dryRun = Boolean(ctx.dryRun);

  const staleLeaseMinutes = resolvePositiveNumber(
    config.staleLeaseMinutes,
    DEFAULT_STALE_LEASE_MINUTES
  );
  const staleCutoff = new Date(now.getTime() - staleLeaseMinutes * MINUTE_MS);
  const previousUtcDateKey = getPreviousUtcDateKey(now);

  const staleResumeFilter = {
    improvingAt: { $ne: null, $lt: staleCutoff },
  };
  const staleInterviewFilter = {
    questions: {
      $elemMatch: {
        evaluatingAt: { $ne: null, $lt: staleCutoff },
      },
    },
  };
  const expiredLockoutFilter = {
    lockUntil: { $ne: null, $lte: now },
  };
  const expiredRunningLockFilter = {
    jobName: { $ne: name },
    lastStatus: 'running',
    expiresAt: { $ne: null, $lt: now },
  };

  let clearedResumeLeases;
  let clearedInterviewLeases;
  let clearedExpiredLockouts;
  let recoveredExpiredLocks;
  let previousDayStatDoc;

  if (dryRun) {
    [
      clearedResumeLeases,
      clearedInterviewLeases,
      clearedExpiredLockouts,
      recoveredExpiredLocks,
      previousDayStatDoc,
    ] = await Promise.all([
      ResumeAnalysis.countDocuments(staleResumeFilter),
      Interview.countDocuments(staleInterviewFilter),
      User.countDocuments(expiredLockoutFilter),
      JobLock.countDocuments(expiredRunningLockFilter),
      DailyStatistic.exists({ date: previousUtcDateKey }),
    ]);
  } else {
    const [resumeRes, interviewRes, lockoutRes, lockRes, statDoc] = await Promise.all([
      ResumeAnalysis.updateMany(staleResumeFilter, {
        $unset: { improvingAt: 1 },
      }),
      Interview.updateMany(
        staleInterviewFilter,
        { $unset: { 'questions.$[q].evaluatingAt': 1 } },
        {
          arrayFilters: [{ 'q.evaluatingAt': { $ne: null, $lt: staleCutoff } }],
        }
      ),
      User.updateMany(expiredLockoutFilter, {
        $unset: { lockUntil: 1 },
        $set: { failedLoginAttempts: 0 },
      }),
      JobLock.updateMany(expiredRunningLockFilter, {
        $set: {
          lastStatus: 'failed',
          lastError: 'lease_expired_recovered',
          ownerId: null,
          lockedAt: null,
          expiresAt: null,
        },
      }),
      DailyStatistic.exists({ date: previousUtcDateKey }),
    ]);

    clearedResumeLeases = resumeRes?.modifiedCount ?? 0;
    clearedInterviewLeases = interviewRes?.modifiedCount ?? 0;
    clearedExpiredLockouts = lockoutRes?.modifiedCount ?? 0;
    recoveredExpiredLocks = lockRes?.modifiedCount ?? 0;
    previousDayStatDoc = statDoc;
  }

  const previousDayStatsPresent = Boolean(previousDayStatDoc);

  const summary = {
    clearedResumeLeases,
    clearedInterviewLeases,
    clearedExpiredLockouts,
    recoveredExpiredLocks,
    previousDayStatsPresent,
    dryRun,
  };

  if (!previousDayStatsPresent) {
    safeLog(
      logger,
      'warn',
      'maintenance_previous_stats_missing',
      'Previous UTC day DailyStatistic record is missing.',
      { date: previousUtcDateKey }
    );
  }

  safeLog(
    logger,
    'info',
    dryRun ? 'maintenance_dry_run_completed' : 'maintenance_completed',
    dryRun
      ? 'Maintenance dry run completed without mutating records.'
      : 'Maintenance job completed.',
    summary
  );

  return summary;
}

module.exports = {
  name,
  scheduleKey,
  description,
  run,
};
