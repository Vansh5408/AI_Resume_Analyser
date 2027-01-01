const fs = require('fs');
const path = require('path');
const JobLock = require('../models/JobLock');
const JobExecutionLog = require('../models/JobExecutionLog');
const ReminderLog = require('../models/ReminderLog');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const EXPIRED_LOCK_BUFFER_MS = HOUR_MS;
const DEFAULT_LOG_RETENTION_DAYS = 30;
const DEFAULT_REMINDER_RETENTION_DAYS = 90;
const DEFAULT_UPLOAD_MAX_AGE_HOURS = 24;
const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, '../uploads');

const name = 'cleanup';
const scheduleKey = 'cleanup';
const description =
  'Removes expired non-running job locks, aged execution/reminder logs, and orphaned temporary upload files.';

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

function safeLog(logger, level, event, message, extra) {
  if (logger && typeof logger[level] === 'function') {
    logger[level](event, message, extra);
  }
}

function isStrictlyInsideDir(parentRealPath, childRealPath) {
  const relative = path.relative(parentRealPath, childRealPath);
  if (!relative || relative === '.') return false;
  if (relative === '..' || relative.startsWith(`..${path.sep}`)) return false;
  if (path.isAbsolute(relative)) return false;
  return true;
}

async function cleanupOrphanedUploads({ uploadsDir, cutoffMs, dryRun, logger }) {
  let deletedTempFiles = 0;
  let skippedFiles = 0;

  let realUploadsDir;
  try {
    realUploadsDir = await fs.promises.realpath(uploadsDir);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { deletedTempFiles, skippedFiles };
    }
    safeLog(logger, 'warn', 'cleanup_uploads_unavailable', 'Unable to access uploads directory.', {
      errorCode: err?.code || 'UNKNOWN',
    });
    return { deletedTempFiles, skippedFiles };
  }

  let entries;
  try {
    entries = await fs.promises.readdir(realUploadsDir);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { deletedTempFiles, skippedFiles };
    }
    safeLog(logger, 'warn', 'cleanup_uploads_readdir_failed', 'Unable to list uploads directory.', {
      errorCode: err?.code || 'UNKNOWN',
    });
    return { deletedTempFiles, skippedFiles };
  }

  for (const entryName of entries) {
    if (entryName.startsWith('.')) {
      skippedFiles += 1;
      continue;
    }

    const candidatePath = path.join(realUploadsDir, entryName);
    try {
      const stat = await fs.promises.lstat(candidatePath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        skippedFiles += 1;
        continue;
      }

      const realCandidatePath = await fs.promises.realpath(candidatePath);
      if (!isStrictlyInsideDir(realUploadsDir, realCandidatePath)) {
        skippedFiles += 1;
        continue;
      }

      if (stat.mtimeMs >= cutoffMs) {
        continue;
      }

      if (!dryRun) {
        await fs.promises.unlink(realCandidatePath);
      }
      deletedTempFiles += 1;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        continue;
      }
      skippedFiles += 1;
      safeLog(logger, 'warn', 'cleanup_upload_entry_skipped', 'Skipped upload entry due to file error.', {
        errorCode: err?.code || 'UNKNOWN',
      });
    }
  }

  return { deletedTempFiles, skippedFiles };
}

/**
 * Safely delete expired non-running job locks, aged execution and reminder logs,
 * and orphaned temporary files directly inside the uploads directory.
 * Never deletes User, ResumeAnalysis, Interview, or DailyStatistic documents.
 *
 * @param {object} [ctx]
 * @param {Date|string|number} [ctx.now]
 * @param {object} [ctx.config]
 * @param {object} [ctx.logger]
 * @param {boolean} [ctx.dryRun]
 * @param {{ uploadsDir?: string }} [ctx.options]
 * @returns {Promise<{
 *   deletedJobLocks: number,
 *   deletedExecutionLogs: number,
 *   deletedReminderLogs: number,
 *   deletedTempFiles: number,
 *   skippedFiles: number,
 *   dryRun: boolean
 * }>}
 */
async function run(ctx = {}) {
  const now = resolveNow(ctx.now);
  const config = ctx.config && typeof ctx.config === 'object' ? ctx.config : {};
  const options = ctx.options && typeof ctx.options === 'object' ? ctx.options : {};
  const logger = ctx.logger || null;
  const dryRun = Boolean(ctx.dryRun);

  const logRetentionDays = resolvePositiveNumber(
    config.logRetentionDays,
    DEFAULT_LOG_RETENTION_DAYS
  );
  const reminderRetentionDays = resolvePositiveNumber(
    config.reminderRetentionDays,
    DEFAULT_REMINDER_RETENTION_DAYS
  );
  const uploadMaxAgeHours = resolvePositiveNumber(
    config.uploadMaxAgeHours,
    DEFAULT_UPLOAD_MAX_AGE_HOURS
  );
  const uploadsDir =
    typeof options.uploadsDir === 'string' && options.uploadsDir.trim()
      ? options.uploadsDir.trim()
      : DEFAULT_UPLOADS_DIR;

  const expiredLockCutoff = new Date(now.getTime() - EXPIRED_LOCK_BUFFER_MS);
  const logRetentionCutoff = new Date(now.getTime() - logRetentionDays * DAY_MS);
  const reminderRetentionCutoff = new Date(now.getTime() - reminderRetentionDays * DAY_MS);
  const uploadCutoffMs = now.getTime() - uploadMaxAgeHours * HOUR_MS;

  const expiredLockFilter = {
    expiresAt: { $ne: null, $lt: expiredLockCutoff },
    lastStatus: { $ne: 'running' },
  };
  const oldExecutionLogFilter = {
    startedAt: { $lt: logRetentionCutoff },
  };
  const oldReminderLogFilter = {
    createdAt: { $lt: reminderRetentionCutoff },
  };

  let deletedJobLocks;
  let deletedExecutionLogs;
  let deletedReminderLogs;

  if (dryRun) {
    [deletedJobLocks, deletedExecutionLogs, deletedReminderLogs] = await Promise.all([
      JobLock.countDocuments(expiredLockFilter),
      JobExecutionLog.countDocuments(oldExecutionLogFilter),
      ReminderLog.countDocuments(oldReminderLogFilter),
    ]);
  } else {
    const [lockRes, logRes, reminderRes] = await Promise.all([
      JobLock.deleteMany(expiredLockFilter),
      JobExecutionLog.deleteMany(oldExecutionLogFilter),
      ReminderLog.deleteMany(oldReminderLogFilter),
    ]);
    deletedJobLocks = lockRes?.deletedCount ?? 0;
    deletedExecutionLogs = logRes?.deletedCount ?? 0;
    deletedReminderLogs = reminderRes?.deletedCount ?? 0;
  }

  const { deletedTempFiles, skippedFiles } = await cleanupOrphanedUploads({
    uploadsDir,
    cutoffMs: uploadCutoffMs,
    dryRun,
    logger,
  });

  const summary = {
    deletedJobLocks,
    deletedExecutionLogs,
    deletedReminderLogs,
    deletedTempFiles,
    skippedFiles,
    dryRun,
  };

  safeLog(
    logger,
    'info',
    dryRun ? 'cleanup_dry_run_completed' : 'cleanup_completed',
    dryRun ? 'Cleanup dry run completed without deleting records.' : 'Cleanup job completed.',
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
