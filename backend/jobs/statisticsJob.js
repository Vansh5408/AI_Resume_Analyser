const User = require('../models/User');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const Interview = require('../models/Interview');
const ReminderLog = require('../models/ReminderLog');
const DailyStatistic = require('../models/DailyStatistic');

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function isValidDateKey(value) {
  if (typeof value !== 'string' || !DATE_KEY_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map((part) => Number.parseInt(part, 10));
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatUtcDateKey(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function resolveNow(rawNow) {
  if (rawNow === undefined || rawNow === null) return new Date();
  const parsed = rawNow instanceof Date ? new Date(rawNow.getTime()) : new Date(rawNow);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('ctx.now must be a valid Date or timestamp.');
  }
  return parsed;
}

function resolveTargetDateWindow(rawDate, now) {
  let date;
  if (rawDate !== undefined && rawDate !== null) {
    if (!isValidDateKey(rawDate)) {
      throw new Error('options.date must be a valid UTC calendar date formatted as YYYY-MM-DD.');
    }
    date = rawDate;
  } else {
    const utcTodayStartMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    );
    date = formatUtcDateKey(new Date(utcTodayStartMs - DAY_MS));
  }

  const [year, month, day] = date.split('-').map((part) => Number.parseInt(part, 10));
  const dayStart = new Date(Date.UTC(year, month - 1, day));
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);

  return { date, dayStart, dayEnd };
}

function roundScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(100, value));
  const rounded = Math.round((clamped + Number.EPSILON) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

async function upsertDailyStatistic(date, doc) {
  const queryOptions = {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true,
    runValidators: true,
  };
  try {
    return await DailyStatistic.findOneAndUpdate({ date }, { $set: doc }, queryOptions);
  } catch (err) {
    if (err && err.code === 11000) {
      return DailyStatistic.findOneAndUpdate({ date }, { $set: doc }, queryOptions);
    }
    throw err;
  }
}

/**
 * Compute daily UTC platform statistics from MongoDB collections and atomically
 * upsert the snapshot into DailyStatistic (unless dryRun is enabled).
 *
 * @param {object} ctx - Job execution context ({ now, logger, dryRun, options }).
 * @returns {Promise<object>} Plain JSON-serializable daily statistics summary.
 */
async function run(ctx = {}) {
  const startMs = Date.now();
  const options = ctx && typeof ctx.options === 'object' && ctx.options ? ctx.options : {};
  const logger = ctx.logger || null;
  const dryRun = Boolean(ctx.dryRun);
  const now = resolveNow(ctx.now);
  const { date, dayStart, dayEnd } = resolveTargetDateWindow(options.date, now);
  const dateRange = { $gte: dayStart, $lt: dayEnd };

  const [
    totalUsers,
    newUsersOnDate,
    optedOutOfReminders,
    activeAiUsersOnDate,
    resumeFacetRows,
    interviewFacetRows,
    reminderRows,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ createdAt: dateRange }),
    User.countDocuments({ emailRemindersEnabled: false }),
    User.countDocuments({ aiUsageDate: date, aiUsageCount: { $gt: 0 } }),
    ResumeAnalysis.aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                avgAtsScore: { $avg: '$atsScore' },
                withImprovedVersion: {
                  $sum: {
                    $cond: [{ $eq: [{ $type: '$improvedVersion' }, 'object'] }, 1, 0],
                  },
                },
                totalCoverLetters: {
                  $sum: {
                    $cond: [
                      { $isArray: '$coverLetters' },
                      { $size: '$coverLetters' },
                      0,
                    ],
                  },
                },
              },
            },
          ],
          onDate: [
            { $match: { createdAt: dateRange } },
            {
              $group: {
                _id: null,
                createdOnDate: { $sum: 1 },
                aiPoweredOnDate: {
                  $sum: { $cond: [{ $eq: ['$aiPowered', true] }, 1, 0] },
                },
                fallbackOnDate: {
                  $sum: { $cond: [{ $eq: ['$usedFallback', true] }, 1, 0] },
                },
              },
            },
          ],
        },
      },
    ]),
    Interview.aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                inProgressTotal: {
                  $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] },
                },
              },
            },
          ],
          completedTotals: [
            { $match: { status: 'completed' } },
            {
              $group: {
                _id: null,
                avgCompletedScore: { $avg: '$overallScore' },
              },
            },
          ],
          createdOnDate: [
            { $match: { createdAt: dateRange } },
            { $count: 'count' },
          ],
          completedOnDate: [
            { $match: { status: 'completed', updatedAt: dateRange } },
            { $count: 'count' },
          ],
        },
      },
    ]),
    ReminderLog.aggregate([
      { $match: { date } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const resumeTotals = resumeFacetRows?.[0]?.totals?.[0] || null;
  const resumeOnDate = resumeFacetRows?.[0]?.onDate?.[0] || null;

  const interviewTotals = interviewFacetRows?.[0]?.totals?.[0] || null;
  const interviewCompletedTotals = interviewFacetRows?.[0]?.completedTotals?.[0] || null;
  const interviewCreatedOnDate = interviewFacetRows?.[0]?.createdOnDate?.[0]?.count || 0;
  const interviewCompletedOnDate = interviewFacetRows?.[0]?.completedOnDate?.[0]?.count || 0;

  const reminderCounts = {
    sentOnDate: 0,
    skippedOnDate: 0,
    failedOnDate: 0,
  };
  for (const row of reminderRows || []) {
    if (row._id === 'sent') reminderCounts.sentOnDate = row.count || 0;
    else if (row._id === 'skipped') reminderCounts.skippedOnDate = row.count || 0;
    else if (row._id === 'failed') reminderCounts.failedOnDate = row.count || 0;
  }

  const users = {
    total: totalUsers,
    newOnDate: newUsersOnDate,
    optedOutOfReminders,
    activeAiUsersOnDate,
  };

  const resumes = {
    total: resumeTotals?.total || 0,
    createdOnDate: resumeOnDate?.createdOnDate || 0,
    avgAtsScore: roundScore(resumeTotals?.avgAtsScore),
    aiPoweredOnDate: resumeOnDate?.aiPoweredOnDate || 0,
    fallbackOnDate: resumeOnDate?.fallbackOnDate || 0,
    withImprovedVersion: resumeTotals?.withImprovedVersion || 0,
    totalCoverLetters: resumeTotals?.totalCoverLetters || 0,
  };

  const interviews = {
    total: interviewTotals?.total || 0,
    createdOnDate: interviewCreatedOnDate,
    completedOnDate: interviewCompletedOnDate,
    inProgressTotal: interviewTotals?.inProgressTotal || 0,
    avgCompletedScore: roundScore(interviewCompletedTotals?.avgCompletedScore),
  };

  const reminders = reminderCounts;

  if (!dryRun) {
    const durationMs = Math.max(0, Date.now() - startMs);
    await upsertDailyStatistic(date, {
      date,
      timezone: 'UTC',
      users,
      resumes,
      interviews,
      reminders,
      computedAt: new Date(),
      durationMs,
    });
  }

  const summary = {
    date,
    timezone: 'UTC',
    users,
    resumes,
    interviews,
    reminders,
    dryRun,
  };

  logger?.info?.(
    'statistics_completed',
    dryRun ? 'Computed daily statistics (dry run).' : 'Computed and saved daily statistics.',
    { status: 'succeeded', meta: { date, timezone: 'UTC', dryRun } }
  );

  return summary;
}

module.exports = {
  name: 'statistics',
  scheduleKey: 'statistics',
  description: 'Compute and store daily UTC platform statistics in DailyStatistic.',
  run,
};
