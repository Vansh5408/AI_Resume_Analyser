const User = require('../models/User');
const Interview = require('../models/Interview');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const ReminderLog = require('../models/ReminderLog');
const { isEmailConfigured, escapeHtml, sendEmail } = require('../services/emailService');
const { buildUnsubscribeUrl } = require('../utils/unsubscribeToken');
const { isValidEmail, sanitizeSingleLine } = require('../utils/constants');

const REMINDER_TYPE = 'daily_digest';
const MAX_SEND_ATTEMPTS = 3;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DEFAULT_MIN_IDLE_HOURS = 24;
const DEFAULT_MAX_AGE_DAYS = 14;
const DEFAULT_BATCH_SIZE = 50;
const EMAIL_ADDRESS_REGEX = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;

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

function resolveDateKey(rawDate, now) {
  if (rawDate === undefined || rawDate === null) {
    return formatUtcDateKey(now);
  }
  if (!isValidDateKey(rawDate)) {
    throw new Error('options.date must be a valid UTC calendar date formatted as YYYY-MM-DD.');
  }
  return rawDate;
}

function resolvePositiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function resolvePositiveInt(value, fallback) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function resolveFrontendOrigin(rawUrl, env = process.env) {
  if (typeof rawUrl !== 'string') return '';
  const firstEntry = rawUrl.split(',')[0].trim();
  if (!firstEntry || /[\r\n<>]/.test(firstEntry)) return '';
  const isProduction =
    typeof env?.NODE_ENV === 'string' && env.NODE_ENV.trim().toLowerCase() === 'production';
  try {
    const parsed = new URL(firstEntry);
    if (isProduction ? parsed.protocol !== 'https:' : parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function sanitizeReason(rawReason, fallback = 'send_failed') {
  const cleaned = sanitizeSingleLine(String(rawReason ?? ''), 200)
    .replace(EMAIL_ADDRESS_REGEX, '[REDACTED_EMAIL]');
  return cleaned || fallback;
}

function formatFailureReason(result) {
  const base = result && typeof result.reason === 'string' ? result.reason : 'send_failed';
  const suffix =
    result && typeof result.statusCode === 'number' && Number.isInteger(result.statusCode)
      ? `_${result.statusCode}`
      : '';
  return sanitizeReason(`${base}${suffix}`, 'send_failed');
}

function pluralize(count, singular, plural) {
  return count === 1 ? singular : plural;
}

function buildDigestContent({
  userName,
  unfinishedInterviews,
  resumesWithoutImprovement,
  frontendOrigin,
  hasUnsubscribeHeader,
}) {
  const safeName = sanitizeSingleLine(userName, 50) || 'there';
  const interviewLabel = pluralize(unfinishedInterviews, 'unfinished mock interview', 'unfinished mock interviews');
  const resumeLabel = pluralize(resumesWithoutImprovement, 'resume ready for AI improvement', 'resumes ready for AI improvement');

  let subject = 'Pick up where you left off — AI CareerForge';
  if (unfinishedInterviews > 0 && resumesWithoutImprovement === 0) {
    subject = `${unfinishedInterviews} ${pluralize(unfinishedInterviews, 'unfinished mock interview', 'unfinished mock interviews')} waiting — AI CareerForge`;
  } else if (resumesWithoutImprovement > 0 && unfinishedInterviews === 0) {
    subject = `${resumesWithoutImprovement} ${pluralize(resumesWithoutImprovement, 'resume', 'resumes')} ready to improve — AI CareerForge`;
  }

  const dashboardUrl = frontendOrigin ? `${frontendOrigin}/dashboard` : '';
  const profileUrl = frontendOrigin ? `${frontendOrigin}/profile` : '';
  const interviewUrl = frontendOrigin ? `${frontendOrigin}/interview` : '';
  const resumeUrl = frontendOrigin ? `${frontendOrigin}/resume-analyzer` : '';

  const textLines = [
    `Hi ${safeName},`,
    '',
    'Here is a quick summary of your unfinished activity on AI CareerForge:',
  ];
  if (unfinishedInterviews > 0) {
    textLines.push(
      `- ${unfinishedInterviews} ${interviewLabel}${interviewUrl ? `: ${interviewUrl}` : ''}`
    );
  }
  if (resumesWithoutImprovement > 0) {
    textLines.push(
      `- ${resumesWithoutImprovement} ${resumeLabel}${resumeUrl ? `: ${resumeUrl}` : ''}`
    );
  }
  textLines.push('');
  if (dashboardUrl) {
    textLines.push(`Continue on your dashboard: ${dashboardUrl}`);
  } else {
    textLines.push('Sign in to AI CareerForge to continue where you left off.');
  }
  textLines.push('');
  if (profileUrl) {
    textLines.push(`Manage email reminders in your profile settings: ${profileUrl}`);
  } else {
    textLines.push('You can turn off daily reminders anytime in your AI CareerForge profile settings.');
  }
  if (hasUnsubscribeHeader) {
    textLines.push('You can also use your email client\'s one-click Unsubscribe button.');
  }

  const listItemsHtml = [];
  if (unfinishedInterviews > 0) {
    const linkHtml = interviewUrl
      ? ` — <a href="${escapeHtml(interviewUrl)}" style="color:#2563eb;text-decoration:none;font-weight:600;">Resume interview</a>`
      : '';
    listItemsHtml.push(
      `<li style="margin:0 0 10px 0;color:#1f2937;font-size:15px;line-height:1.5;"><strong>${unfinishedInterviews}</strong> ${escapeHtml(interviewLabel)}${linkHtml}</li>`
    );
  }
  if (resumesWithoutImprovement > 0) {
    const linkHtml = resumeUrl
      ? ` — <a href="${escapeHtml(resumeUrl)}" style="color:#2563eb;text-decoration:none;font-weight:600;">Improve resume</a>`
      : '';
    listItemsHtml.push(
      `<li style="margin:0 0 10px 0;color:#1f2937;font-size:15px;line-height:1.5;"><strong>${resumesWithoutImprovement}</strong> ${escapeHtml(resumeLabel)}${linkHtml}</li>`
    );
  }

  const ctaHtml = dashboardUrl
    ? `<p style="margin:24px 0 8px 0;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px;">Open Dashboard</a></p>`
    : '<p style="margin:20px 0 8px 0;color:#374151;font-size:15px;line-height:1.5;">Sign in to AI CareerForge to continue where you left off.</p>';

  const footerSettingsHtml = profileUrl
    ? `Manage email reminders in your <a href="${escapeHtml(profileUrl)}" style="color:#6b7280;text-decoration:underline;">profile settings</a>.`
    : 'You can turn off daily reminders anytime in your AI CareerForge profile settings.';
  const oneClickFooterHtml = hasUnsubscribeHeader
    ? ' You may also use your email client&#39;s one-click Unsubscribe button.'
    : '';

  const htmlContent = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body style="margin:0;padding:24px;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;">',
    '<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px;">',
    '<p style="margin:0 0 4px 0;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#2563eb;">AI CareerForge</p>',
    `<h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.35;color:#111827;">Hi ${escapeHtml(safeName)}, pick up where you left off</h1>`,
    '<p style="margin:0 0 14px 0;color:#374151;font-size:15px;line-height:1.5;">Here is a quick summary of your unfinished career prep activity:</p>',
    `<ul style="margin:0 0 8px 0;padding-left:20px;">${listItemsHtml.join('')}</ul>`,
    ctaHtml,
    `<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 16px 0;">`,
    `<p style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;">${footerSettingsHtml}${oneClickFooterHtml}</p>`,
    '</div>',
    '</body>',
    '</html>',
  ].join('\n');

  return {
    subject,
    htmlContent,
    textContent: textLines.join('\n'),
  };
}

async function claimReminderSlot({ userId, date, activities, existing }) {
  const tryRetry = () =>
    ReminderLog.findOneAndUpdate(
      {
        userId,
        date,
        type: REMINDER_TYPE,
        status: 'failed',
        attempts: { $lt: MAX_SEND_ATTEMPTS },
      },
      {
        $set: {
          status: 'pending',
          reason: '',
          activities,
        },
        $inc: { attempts: 1 },
      },
      { new: true }
    );

  if (existing) {
    return tryRetry();
  }

  try {
    return await ReminderLog.create({
      userId,
      date,
      type: REMINDER_TYPE,
      status: 'pending',
      reason: '',
      activities,
      attempts: 1,
      sentAt: null,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return tryRetry();
    }
    throw err;
  }
}

async function collectUnfinishedActivities(windowStart, windowEnd) {
  const [interviewRows, resumeRows] = await Promise.all([
    Interview.aggregate([
      {
        $match: {
          status: 'in-progress',
          updatedAt: { $gte: windowStart, $lte: windowEnd },
        },
      },
      {
        $group: {
          _id: '$userId',
          count: { $sum: 1 },
        },
      },
    ]),
    ResumeAnalysis.aggregate([
      {
        $match: {
          improvedVersion: null,
          createdAt: { $gte: windowStart, $lte: windowEnd },
        },
      },
      {
        $group: {
          _id: '$userId',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const byUser = new Map();

  for (const row of interviewRows) {
    if (!row || !row._id) continue;
    const key = String(row._id);
    const entry = byUser.get(key) || {
      userId: row._id,
      unfinishedInterviews: 0,
      resumesWithoutImprovement: 0,
    };
    entry.unfinishedInterviews = Number(row.count) || 0;
    byUser.set(key, entry);
  }

  for (const row of resumeRows) {
    if (!row || !row._id) continue;
    const key = String(row._id);
    const entry = byUser.get(key) || {
      userId: row._id,
      unfinishedInterviews: 0,
      resumesWithoutImprovement: 0,
    };
    entry.resumesWithoutImprovement = Number(row.count) || 0;
    byUser.set(key, entry);
  }

  return byUser;
}

/**
 * Send daily digest reminder emails to opted-in users with unfinished interviews
 * or resume analyses within the configured idle/age window.
 *
 * @param {object} ctx - Job execution context ({ now, config, logger, dryRun, options }).
 * @returns {Promise<object>} Plain JSON-serializable execution summary without PII or secrets.
 */
async function run(ctx = {}) {
  const options = ctx && typeof ctx.options === 'object' && ctx.options ? ctx.options : {};
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const fetchImpl = options.fetchImpl;
  const logger = ctx.logger || null;
  const dryRun = Boolean(ctx.dryRun);
  const config = ctx.config && typeof ctx.config === 'object' ? ctx.config : {};
  const now = resolveNow(ctx.now);
  const date = resolveDateKey(options.date, now);

  const emailConfigured = isEmailConfigured(env);
  if (!emailConfigured && !dryRun) {
    logger?.info?.(
      'daily_reminder_skipped_unconfigured',
      'Brevo email is not configured; skipping daily reminders.',
      {
        status: 'skipped',
        meta: { date, emailConfigured: false, reason: 'email_not_configured' },
      }
    );
    return {
      date,
      emailConfigured: false,
      eligibleUsers: 0,
      sent: 0,
      skipped: true,
      failed: 0,
      alreadyProcessed: 0,
      reason: 'email_not_configured',
      dryRun: false,
    };
  }

  const minIdleHours = resolvePositiveNumber(config.reminderMinIdleHours, DEFAULT_MIN_IDLE_HOURS);
  const maxAgeDays = resolvePositiveNumber(config.reminderMaxAgeDays, DEFAULT_MAX_AGE_DAYS);
  const batchSize = resolvePositiveInt(config.reminderBatchSize, DEFAULT_BATCH_SIZE);

  const windowStart = new Date(now.getTime() - maxAgeDays * DAY_MS);
  const windowEnd = new Date(now.getTime() - minIdleHours * HOUR_MS);

  if (windowStart > windowEnd) {
    logger?.warn?.(
      'daily_reminder_empty_window',
      'Reminder activity window is empty because maxAgeDays is shorter than minIdleHours.',
      { meta: { date, minIdleHours, maxAgeDays } }
    );
    return dryRun
      ? {
          date,
          emailConfigured,
          eligibleUsers: 0,
          wouldSend: 0,
          sent: 0,
          skipped: 0,
          failed: 0,
          alreadyProcessed: 0,
          dryRun: true,
        }
      : {
          date,
          emailConfigured: true,
          eligibleUsers: 0,
          sent: 0,
          skipped: 0,
          failed: 0,
          alreadyProcessed: 0,
          dryRun: false,
        };
  }

  const activityByUser = await collectUnfinishedActivities(windowStart, windowEnd);
  if (activityByUser.size === 0) {
    return dryRun
      ? {
          date,
          emailConfigured,
          eligibleUsers: 0,
          wouldSend: 0,
          sent: 0,
          skipped: 0,
          failed: 0,
          alreadyProcessed: 0,
          dryRun: true,
        }
      : {
          date,
          emailConfigured: true,
          eligibleUsers: 0,
          sent: 0,
          skipped: 0,
          failed: 0,
          alreadyProcessed: 0,
          dryRun: false,
        };
  }

  const candidateIds = [...activityByUser.values()].map((entry) => entry.userId);
  const users = await User.find({
    _id: { $in: candidateIds },
    emailRemindersEnabled: { $ne: false },
  })
    .select('_id name email emailRemindersEnabled')
    .lean();

  users.sort((a, b) => String(a._id).localeCompare(String(b._id)));

  const eligibleUsers = users.length;
  const validUsers = [];
  let invalidEmailSkipped = 0;

  for (const user of users) {
    if (!isValidEmail(user?.email)) {
      invalidEmailSkipped += 1;
      continue;
    }
    validUsers.push(user);
  }

  const existingLogs =
    validUsers.length > 0
      ? await ReminderLog.find({
          userId: { $in: validUsers.map((user) => user._id) },
          date,
          type: REMINDER_TYPE,
        })
          .select('userId status attempts')
          .lean()
      : [];

  const existingByUser = new Map(existingLogs.map((log) => [String(log.userId), log]));

  const frontendOrigin = resolveFrontendOrigin(env.FRONTEND_URL, env);
  const apiPublicUrl =
    (typeof env.API_PUBLIC_URL === 'string' && env.API_PUBLIC_URL.trim()) ||
    (typeof env.RENDER_EXTERNAL_URL === 'string' && env.RENDER_EXTERNAL_URL.trim()) ||
    '';

  let alreadyProcessed = 0;
  let wouldSend = 0;
  let sent = 0;
  let skipped = invalidEmailSkipped;
  let failed = 0;
  let deferred = 0;
  let attemptsMade = 0;

  for (const user of validUsers) {
    const userKey = String(user._id);
    const existing = existingByUser.get(userKey) || null;

    if (existing) {
      const isTerminal =
        existing.status === 'sent' ||
        existing.status === 'pending' ||
        existing.status === 'skipped' ||
        (existing.status === 'failed' && (existing.attempts || 0) >= MAX_SEND_ATTEMPTS);
      if (isTerminal) {
        alreadyProcessed += 1;
        continue;
      }
    }

    if (dryRun) {
      if (wouldSend < batchSize) {
        wouldSend += 1;
      } else {
        deferred += 1;
      }
      continue;
    }

    if (attemptsMade >= batchSize) {
      deferred += 1;
      continue;
    }

    const activity = activityByUser.get(userKey);
    const activities = {
      unfinishedInterviews: activity ? activity.unfinishedInterviews : 0,
      resumesWithoutImprovement: activity ? activity.resumesWithoutImprovement : 0,
    };

    let claimed = null;
    try {
      claimed = await claimReminderSlot({
        userId: user._id,
        date,
        activities,
        existing,
      });
    } catch (err) {
      failed += 1;
      logger?.warn?.(
        'daily_reminder_claim_failed',
        'Failed to claim reminder log slot for user.',
        { meta: { date, errorName: err?.name || 'Error' } }
      );
      continue;
    }

    if (!claimed) {
      alreadyProcessed += 1;
      continue;
    }

    attemptsMade += 1;

    try {
      const unsubscribeUrl = apiPublicUrl
        ? buildUnsubscribeUrl(user._id, apiPublicUrl, { nowMs: now.getTime(), env })
        : null;
      const digest = buildDigestContent({
        userName: user.name,
        unfinishedInterviews: activities.unfinishedInterviews,
        resumesWithoutImprovement: activities.resumesWithoutImprovement,
        frontendOrigin,
        hasUnsubscribeHeader: Boolean(unsubscribeUrl),
      });
      const cleanName = sanitizeSingleLine(user.name, 100);
      const recipient = cleanName
        ? { email: user.email.trim(), name: cleanName }
        : user.email.trim();

      const result = await sendEmail({
        to: recipient,
        subject: digest.subject,
        htmlContent: digest.htmlContent,
        textContent: digest.textContent,
        unsubscribeUrl: unsubscribeUrl || undefined,
        tags: ['daily-reminder'],
        env,
        fetchImpl,
      });

      if (result && result.sent) {
        const providerMessageId =
          typeof result.messageId === 'string' && result.messageId.trim()
            ? result.messageId.trim().slice(0, 255)
            : null;
        await ReminderLog.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'sent',
              reason: '',
              providerMessageId,
              sentAt: new Date(),
            },
          }
        );
        sent += 1;
      } else if (result && result.skipped) {
        await ReminderLog.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'skipped',
              reason: sanitizeReason(result.reason, 'email_skipped'),
            },
          }
        );
        skipped += 1;
      } else {
        await ReminderLog.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'failed',
              reason: formatFailureReason(result),
            },
          }
        );
        failed += 1;
      }
    } catch (err) {
      failed += 1;
      try {
        await ReminderLog.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'failed',
              reason: sanitizeReason(err?.name || 'send_exception', 'send_exception'),
            },
          }
        );
      } catch {
        // Keep processing remaining users even if updating the failed log row fails.
      }
      logger?.warn?.(
        'daily_reminder_send_exception',
        'Unexpected error while sending daily reminder email.',
        { meta: { date, errorName: err?.name || 'Error' } }
      );
    }
  }

  const batchFailed = !dryRun && failed > 0 && sent === 0;
  const summary = dryRun
    ? {
        date,
        emailConfigured,
        eligibleUsers,
        wouldSend,
        sent: 0,
        skipped,
        failed: 0,
        alreadyProcessed,
        ...(deferred > 0 ? { deferred } : {}),
        dryRun: true,
      }
    : {
        date,
        emailConfigured: true,
        eligibleUsers,
        sent,
        skipped,
        failed,
        alreadyProcessed,
        ...(deferred > 0 ? { deferred } : {}),
        ...(batchFailed
          ? { status: 'failed', errorCode: 'email_delivery_failed' }
          : {}),
        dryRun: false,
      };

  logger?.info?.(
    'daily_reminder_completed',
    dryRun ? 'Completed daily reminder dry run.' : 'Completed daily reminder batch.',
    { status: batchFailed ? 'failed' : 'succeeded', meta: summary }
  );

  return summary;
}

module.exports = {
  name: 'dailyReminder',
  scheduleKey: 'dailyReminder',
  description: 'Send daily digest email reminders for unfinished interviews and resume analyses.',
  run,
};
