const path = require('path');
const dotenv = require('dotenv');
const { connectDB, disconnectDB } = require('../config/db');
const { JOB_NAMES } = require('../jobs');
const { runJobNow } = require('../services/cronService');
const { DEFAULT_SCHEDULES, validateCronConfig } = require('../utils/cronConfig');
const { redactForLog } = require('../utils/jobLogger');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const VALID_TARGETS = new Set([...JOB_NAMES, 'all', 'list']);
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarDate(dateStr) {
  const match = DATE_REGEX.exec(dateStr);
  if (!match) return false;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function getUsage() {
  return [
    'Usage: node scripts/runJob.js <jobName|all|list> [--date=YYYY-MM-DD] [--dry-run]',
    `Jobs: ${JOB_NAMES.join(', ')}`,
  ].join('\n');
}

function parseArgs(argv) {
  let target = null;
  let date = undefined;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg.startsWith('--date=')) {
      const value = arg.slice('--date='.length).trim();
      if (!isValidCalendarDate(value)) {
        return { valid: false, error: `Invalid --date value "${value}". Expected YYYY-MM-DD.` };
      }
      date = value;
      continue;
    }
    if (arg.startsWith('-')) {
      return { valid: false, error: `Unknown flag: ${arg}` };
    }
    if (target !== null) {
      return { valid: false, error: `Unexpected extra argument: ${arg}` };
    }
    target = arg;
  }

  if (!target) {
    return { valid: false, error: 'Missing required target (<jobName|all|list>).' };
  }
  if (!VALID_TARGETS.has(target)) {
    return { valid: false, error: `Unknown job "${target}".` };
  }

  return {
    valid: true,
    target,
    date,
    dryRun,
  };
}

function printJson(payload) {
  process.stdout.write(`${JSON.stringify(redactForLog(payload), null, 2)}\n`);
}

function listJobs() {
  const validation = validateCronConfig(process.env);
  const configuredSchedules = validation.valid ? validation.config.schedules : null;
  const jobs = JOB_NAMES.map((name) => ({
    name,
    defaultSchedule: DEFAULT_SCHEDULES[name],
    ...(configuredSchedules && configuredSchedules[name] !== DEFAULT_SCHEDULES[name]
      ? { configuredSchedule: configuredSchedules[name] }
      : {}),
  }));
  printJson({
    timezone: validation.valid ? validation.config.timezone : 'UTC',
    jobs,
  });
}

async function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (!parsed.valid) {
    process.stderr.write(`${parsed.error}\n${getUsage()}\n`);
    return 1;
  }

  if (parsed.target === 'list') {
    listJobs();
    return 0;
  }

  const jobNames = parsed.target === 'all' ? [...JOB_NAMES] : [parsed.target];
  const options = {
    trigger: 'manual',
    ...(parsed.dryRun ? { dryRun: true } : {}),
    ...(parsed.date ? { date: parsed.date } : {}),
  };

  let connected = false;
  try {
    await connectDB();
    connected = true;

    const results = [];
    for (const name of jobNames) {
      const result = await runJobNow(name, options);
      results.push(result);
    }

    const hasFailure = results.some((r) => r.status === 'failed');
    printJson(
      parsed.target === 'all'
        ? { ok: !hasFailure, results }
        : { ok: !hasFailure, result: results[0] }
    );
    return hasFailure ? 1 : 0;
  } catch (err) {
    process.stderr.write(
      `${JSON.stringify(
        redactForLog({
          ok: false,
          error: err?.message || String(err),
        })
      )}\n`
    );
    return 1;
  } finally {
    if (connected) {
      try {
        await disconnectDB();
      } catch (err) {
        process.stderr.write(
          `${JSON.stringify(
            redactForLog({
              warning: 'Failed to disconnect MongoDB cleanly',
              error: err?.message || String(err),
            })
          )}\n`
        );
      }
    }
  }
}

if (require.main === module) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`${JSON.stringify(redactForLog({ ok: false, error: err?.message || String(err) }))}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  parseArgs,
  isValidCalendarDate,
  main,
};
