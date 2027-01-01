const v8 = require('v8');
const mongoose = require('mongoose');
const { getDbStatus } = require('../config/db');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const Interview = require('../models/Interview');
const JobLock = require('../models/JobLock');
const JobExecutionLog = require('../models/JobExecutionLog');
const { getEmailConfigStatus } = require('../services/emailService');
const { isUnsubscribeTokenConfigured } = require('../utils/unsubscribeToken');

const BYTES_PER_MB = 1024 * 1024;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const PING_TIMEOUT_MS = 5000;
const HIGH_HEAP_THRESHOLD_PCT = 85;
const DEFAULT_STALE_LEASE_MINUTES = 10;

const name = 'healthCheck';
const scheduleKey = 'healthCheck';
const description =
  'Monitors MongoDB connectivity, memory usage, non-secret service readiness flags, stale leases, and recent job failures.';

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

function round2(value) {
  return Math.round(value * 100) / 100;
}

function safeLog(logger, level, event, message, extra) {
  if (logger && typeof logger[level] === 'function') {
    logger[level](event, message, extra);
  }
}

function parseMaxOldSpaceSizeMb(execArgv, nodeOptions) {
  let limitMb = null;
  const applyValue = (raw) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return;
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      limitMb = parsed;
    }
  };

  // Parse NODE_OPTIONS first so explicit CLI execArgv flags take precedence.
  if (typeof nodeOptions === 'string' && nodeOptions.trim()) {
    const regex = /(?:^|\s)--max-old-space-size(?:=|\s+)(\d+)(?=\s|$)/g;
    let match;
    while ((match = regex.exec(nodeOptions)) !== null) {
      applyValue(match[1]);
    }
  }

  if (Array.isArray(execArgv)) {
    for (let i = 0; i < execArgv.length; i += 1) {
      const arg = execArgv[i];
      if (typeof arg !== 'string') continue;
      const trimmed = arg.trim();
      const eqMatch = /^--max-old-space-size=(\d+)$/.exec(trimmed);
      if (eqMatch) {
        applyValue(eqMatch[1]);
      } else if (trimmed === '--max-old-space-size' && i + 1 < execArgv.length) {
        applyValue(execArgv[i + 1]);
      }
    }
  }

  return limitMb;
}

function collectMemoryMetrics(env) {
  const mem = process.memoryUsage();
  const configuredLimitMb = parseMaxOldSpaceSizeMb(process.execArgv, env.NODE_OPTIONS);
  const v8LimitBytes = v8.getHeapStatistics().heap_size_limit;
  const heapLimitBytes =
    configuredLimitMb !== null ? configuredLimitMb * BYTES_PER_MB : v8LimitBytes;
  const heapLimitMb =
    configuredLimitMb !== null ? configuredLimitMb : round2(v8LimitBytes / BYTES_PER_MB);
  const heapUsedPct =
    heapLimitBytes > 0 ? round2((mem.heapUsed / heapLimitBytes) * 100) : 0;

  return {
    rssMb: round2(mem.rss / BYTES_PER_MB),
    heapUsedMb: round2(mem.heapUsed / BYTES_PER_MB),
    heapTotalMb: round2(mem.heapTotal / BYTES_PER_MB),
    externalMb: round2(mem.external / BYTES_PER_MB),
    heapLimitMb,
    heapUsedPct,
  };
}

async function pingDatabase(timeoutMs = PING_TIMEOUT_MS) {
  if (!mongoose.connection || !mongoose.connection.db) {
    return { pingOk: false, pingMs: null };
  }

  const startNs = process.hrtime.bigint();
  let timer = null;
  try {
    const pingPromise = mongoose.connection.db.admin().command({ ping: 1 });
    // Avoid unhandled rejection warnings if the timeout wins Promise.race.
    Promise.resolve(pingPromise).catch(() => {});

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error('Database ping timed out');
        err.code = 'PING_TIMEOUT';
        reject(err);
      }, timeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    });

    await Promise.race([pingPromise, timeoutPromise]);
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    return {
      pingOk: true,
      pingMs: round2(elapsedMs),
    };
  } catch {
    return { pingOk: false, pingMs: null };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function collectDiagnostics({ now, staleLeaseMinutes }) {
  const staleCutoff = new Date(now.getTime() - staleLeaseMinutes * MINUTE_MS);
  const twentyFourHoursAgo = new Date(now.getTime() - DAY_MS);

  const diagnostics = {
    staleResumeLeases: null,
    staleInterviewLeases: null,
    expiredRunningLocks: null,
    recentFailedJobs24h: null,
  };

  let hadQueryFailure = false;
  const runCount = async (key, fn) => {
    try {
      diagnostics[key] = await fn();
    } catch {
      hadQueryFailure = true;
    }
  };

  await Promise.all([
    runCount('staleResumeLeases', () =>
      ResumeAnalysis.countDocuments({
        improvingAt: { $ne: null, $lt: staleCutoff },
      })
    ),
    runCount('staleInterviewLeases', () =>
      Interview.countDocuments({
        questions: {
          $elemMatch: {
            evaluatingAt: { $ne: null, $lt: staleCutoff },
          },
        },
      })
    ),
    runCount('expiredRunningLocks', () =>
      JobLock.countDocuments({
        lastStatus: 'running',
        expiresAt: { $ne: null, $lt: now },
      })
    ),
    runCount('recentFailedJobs24h', () =>
      JobExecutionLog.countDocuments({
        status: 'failed',
        startedAt: { $gte: twentyFourHoursAgo },
      })
    ),
  ]);

  return { diagnostics, hadQueryFailure };
}

/**
 * Inspect database connectivity/ping, safe memory metrics, non-secret service readiness
 * flags, and count-only lease/failure diagnostics. Never throws on DB outage or query errors.
 *
 * @param {object} [ctx]
 * @param {Date|string|number} [ctx.now]
 * @param {object} [ctx.config]
 * @param {object} [ctx.logger]
 * @param {{ env?: NodeJS.ProcessEnv }} [ctx.options]
 * @returns {Promise<{
 *   status: 'ok' | 'degraded',
 *   issues: string[],
 *   db: { state: string, readyState: number, connected: boolean, pingOk: boolean, pingMs: number | null },
 *   uptimeSeconds: number,
 *   memory: { rssMb: number, heapUsedMb: number, heapTotalMb: number, externalMb: number, heapLimitMb: number, heapUsedPct: number },
 *   services: { openaiConfigured: boolean, email: object, unsubscribeConfigured: boolean, cronEnabled: boolean },
 *   diagnostics: { staleResumeLeases: number | null, staleInterviewLeases: number | null, expiredRunningLocks: number | null, recentFailedJobs24h: number | null },
 *   checkedAt: string
 * }>}
 */
async function run(ctx = {}) {
  const now = resolveNow(ctx.now);
  const config = ctx.config && typeof ctx.config === 'object' ? ctx.config : {};
  const options = ctx.options && typeof ctx.options === 'object' ? ctx.options : {};
  const logger = ctx.logger || null;
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const staleLeaseMinutes = resolvePositiveNumber(
    config.staleLeaseMinutes,
    DEFAULT_STALE_LEASE_MINUTES
  );

  const issues = [];
  const dbState = getDbStatus();
  const readyState = mongoose.connection ? mongoose.connection.readyState : 0;
  const connected = dbState === 'connected';

  let pingOk = false;
  let pingMs = null;
  if (connected) {
    const pingResult = await pingDatabase(PING_TIMEOUT_MS);
    pingOk = pingResult.pingOk;
    pingMs = pingResult.pingMs;
    if (!pingOk) {
      issues.push('db_ping_failed');
    }
  } else {
    issues.push('db_disconnected');
  }

  const uptimeSeconds = Math.round(process.uptime());
  const memory = collectMemoryMetrics(env);
  if (memory.heapUsedPct >= HIGH_HEAP_THRESHOLD_PCT) {
    issues.push('high_heap_usage');
  }

  const services = {
    openaiConfigured: Boolean(
      typeof env.OPENAI_API_KEY === 'string' && env.OPENAI_API_KEY.trim()
    ),
    email: getEmailConfigStatus(env),
    unsubscribeConfigured: isUnsubscribeTokenConfigured(env),
    cronEnabled: Boolean(config.enabled),
  };

  let diagnostics = {
    staleResumeLeases: null,
    staleInterviewLeases: null,
    expiredRunningLocks: null,
    recentFailedJobs24h: null,
  };

  if (connected && pingOk) {
    const diagResult = await collectDiagnostics({ now, staleLeaseMinutes });
    diagnostics = diagResult.diagnostics;
    if (diagResult.hadQueryFailure) {
      issues.push('diagnostics_query_failed');
    }
    if (
      (diagnostics.staleResumeLeases || 0) > 0 ||
      (diagnostics.staleInterviewLeases || 0) > 0 ||
      (diagnostics.expiredRunningLocks || 0) > 0
    ) {
      issues.push('stale_leases_detected');
    }
    if ((diagnostics.recentFailedJobs24h || 0) > 0) {
      issues.push('recent_job_failures');
    }
  }

  const status = issues.length > 0 ? 'degraded' : 'ok';
  const summary = {
    status,
    issues,
    db: {
      state: dbState,
      readyState,
      connected,
      pingOk,
      pingMs,
    },
    uptimeSeconds,
    memory,
    services,
    diagnostics,
    checkedAt: now.toISOString(),
  };

  safeLog(
    logger,
    status === 'degraded' ? 'warn' : 'info',
    status === 'degraded' ? 'health_check_degraded' : 'health_check_ok',
    status === 'degraded'
      ? 'Health check reported degraded status.'
      : 'Health check completed cleanly.',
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
