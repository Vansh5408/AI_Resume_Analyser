'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const {
  TEST_MONGODB_URI,
  applyTestEnv,
  connectTestDb,
  clearTestCollections,
  dropAndDisconnectTestDb,
  startTestApp,
  registerAndLogin,
} = require('../helpers/testEnv');
const { installOpenAiStub } = require('../helpers/openaiStub');

applyTestEnv({ ENABLE_CRON_JOBS: 'false' });
installOpenAiStub();

const User = require('../../models/User');
const ResumeAnalysis = require('../../models/ResumeAnalysis');
const Interview = require('../../models/Interview');
const ReminderLog = require('../../models/ReminderLog');
const DailyStatistic = require('../../models/DailyStatistic');
const JobLock = require('../../models/JobLock');
const JobExecutionLog = require('../../models/JobExecutionLog');
const { createApp } = require('../../server');
const { createCronService } = require('../../services/cronService');
const dailyReminderJob = require('../../jobs/dailyReminderJob');
const statisticsJob = require('../../jobs/statisticsJob');
const cleanupJob = require('../../jobs/cleanupJob');
const maintenanceJob = require('../../jobs/maintenanceJob');
const healthCheckJob = require('../../jobs/healthCheckJob');
const { createUnsubscribeToken } = require('../../utils/unsubscribeToken');

const execFileAsync = promisify(execFile);
const BACKEND_ROOT = path.resolve(__dirname, '../..');
const RUN_JOB_SCRIPT = path.join(BACKEND_ROOT, 'scripts', 'runJob.js');
const DUMMY_PASSWORD_HASH = '$2a$04$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDirSafe(dirPath) {
  if (dirPath && fs.existsSync(dirPath)) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
}

async function seedUser(overrides = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const now = overrides.createdAt || new Date();
  const doc = {
    name: overrides.name ?? 'Test User',
    email: overrides.email ?? `cron-${suffix}@example.com`,
    password: DUMMY_PASSWORD_HASH,
    role: 'user',
    avatar: '',
    targetRole: '',
    experienceLevel: '',
    tokenVersion: 0,
    failedLoginAttempts: overrides.failedLoginAttempts ?? 0,
    lockUntil: overrides.lockUntil ?? null,
    aiUsageDate: overrides.aiUsageDate ?? '',
    aiUsageCount: overrides.aiUsageCount ?? 0,
    createdAt: now,
    updatedAt: overrides.updatedAt || now,
  };
  if (overrides.emailRemindersEnabled !== 'OMIT') {
    doc.emailRemindersEnabled = overrides.emailRemindersEnabled ?? true;
  }
  if (overrides.emailRemindersUpdatedAt !== undefined) {
    doc.emailRemindersUpdatedAt = overrides.emailRemindersUpdatedAt;
  }
  const { insertedId } = await User.collection.insertOne(doc);
  return { ...doc, _id: insertedId };
}

async function seedResume(userId, overrides = {}) {
  const now = overrides.createdAt || new Date();
  const doc = {
    userId,
    fileName: overrides.fileName ?? 'resume.pdf',
    resumeText: overrides.resumeText ?? 'Sample resume text',
    jobDescription: overrides.jobDescription ?? 'Sample job description',
    atsScore: overrides.atsScore ?? 75,
    aiPowered: overrides.aiPowered ?? false,
    usedFallback: overrides.usedFallback ?? false,
    improvedVersion: overrides.improvedVersion ?? null,
    coverLetters: overrides.coverLetters ?? [],
    createdAt: now,
    updatedAt: overrides.updatedAt || now,
  };
  if (overrides.improvingAt !== undefined) {
    doc.improvingAt = overrides.improvingAt;
  }
  const { insertedId } = await ResumeAnalysis.collection.insertOne(doc);
  return { ...doc, _id: insertedId };
}

async function seedInterview(userId, overrides = {}) {
  const createdAt = overrides.createdAt || new Date();
  const updatedAt = overrides.updatedAt || createdAt;
  const doc = {
    userId,
    role: overrides.role ?? 'Full Stack Developer',
    experienceLevel: overrides.experienceLevel ?? '1-2 Years',
    mode: 'standard',
    focus: 'mixed',
    questions: overrides.questions ?? [
      {
        question: 'Explain event loop.',
        type: 'technical',
        difficulty: 'medium',
        evaluatingAt: null,
      },
    ],
    overallScore: overrides.overallScore ?? 0,
    status: overrides.status ?? 'in-progress',
    createdAt,
    updatedAt,
  };
  const { insertedId } = await Interview.collection.insertOne(doc);
  return { ...doc, _id: insertedId };
}

function waitForCondition(predicate, timeoutMs = 4000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() >= deadline) return reject(new Error('Condition timed out'));
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

describe('cron jobs, scheduler, opt-out API & CLI integration tests', () => {
  let mongoose;
  let srv;
  const activeServices = [];
  const tempDirs = [];

  before(async () => {
    mongoose = await connectTestDb();
    srv = await startTestApp(createApp());
  });

  beforeEach(async () => {
    await clearTestCollections(mongoose);
  });

  after(async () => {
    while (activeServices.length > 0) {
      const svc = activeServices.pop();
      await svc.stop(2000).catch(() => {});
    }
    while (tempDirs.length > 0) {
      removeDirSafe(tempDirs.pop());
    }
    if (srv) await srv.close();
    await dropAndDisconnectTestDb(mongoose);
  });

  describe('opt-out & unsubscribe API', () => {
    it('toggles emailRemindersEnabled via PATCH /api/auth/profile and rejects non-booleans', async () => {
      const { json } = await registerAndLogin(srv.baseUrl);
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${json.token}`,
      };
      assert.equal(json.user.emailRemindersEnabled, true);

      const badRes = await fetch(`${srv.baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ emailRemindersEnabled: 'false' }),
      });
      assert.equal(badRes.status, 400);
      const badJson = await badRes.json();
      assert.equal(badJson.code, 'VALIDATION_ERROR');
      assert.equal(badJson.field, 'emailRemindersEnabled');

      const offRes = await fetch(`${srv.baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ emailRemindersEnabled: false }),
      });
      assert.equal(offRes.status, 200);
      const offJson = await offRes.json();
      assert.equal(offJson.user.emailRemindersEnabled, false);

      const dbOff = await User.findById(json.user.id).lean();
      assert.equal(dbOff.emailRemindersEnabled, false);
      assert.ok(dbOff.emailRemindersUpdatedAt instanceof Date);

      const onRes = await fetch(`${srv.baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ emailRemindersEnabled: true }),
      });
      assert.equal(onRes.status, 200);
      assert.equal((await onRes.json()).user.emailRemindersEnabled, true);
    });

    it('supports POST /api/auth/unsubscribe via body and query tokens, rejects invalid/expired/GET', async () => {
      const user = await seedUser({ emailRemindersEnabled: true });
      const validToken = createUnsubscribeToken(user._id);
      const expiredToken = createUnsubscribeToken(user._id, {
        nowMs: Date.now() - 60_000,
        ttlMs: 1000,
      });
      const nonexistentToken = createUnsubscribeToken('507f1f77bcf86cd799439099');

      // GET is not allowed
      const getRes = await fetch(`${srv.baseUrl}/api/auth/unsubscribe?token=${encodeURIComponent(validToken)}`);
      assert.ok(getRes.status === 404 || getRes.status === 405, `expected 404/405, got ${getRes.status}`);

      // Invalid and expired tokens rejected with 400
      for (const badToken of ['invalid.token', expiredToken, '']) {
        const res = await fetch(`${srv.baseUrl}/api/auth/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: badToken }),
        });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).code, 'INVALID_UNSUBSCRIBE_TOKEN');
      }

      // Valid body token disables reminders
      const bodyOk = await fetch(`${srv.baseUrl}/api/auth/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: validToken }),
      });
      assert.equal(bodyOk.status, 200);
      const bodyOkJson = await bodyOk.json();
      assert.equal(bodyOkJson.success, true);

      let dbUser = await User.findById(user._id).lean();
      assert.equal(dbUser.emailRemindersEnabled, false);
      assert.ok(dbUser.emailRemindersUpdatedAt instanceof Date);

      // Re-enable and verify RFC 8058 one-click query token
      await User.updateOne({ _id: user._id }, { $set: { emailRemindersEnabled: true } });
      const queryOk = await fetch(
        `${srv.baseUrl}/api/auth/unsubscribe?token=${encodeURIComponent(validToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'List-Unsubscribe=One-Click',
        }
      );
      assert.equal(queryOk.status, 200);
      const queryOkJson = await queryOk.json();
      assert.equal(queryOkJson.success, true);

      dbUser = await User.findById(user._id).lean();
      assert.equal(dbUser.emailRemindersEnabled, false);

      // Nonexistent user returns identical generic success response (no enumeration)
      const ghostRes = await fetch(`${srv.baseUrl}/api/auth/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: nonexistentToken }),
      });
      assert.equal(ghostRes.status, 200);
      assert.deepEqual(await ghostRes.json(), bodyOkJson);
    });
  });

  describe('cronService lifecycle, locking & scheduling', () => {
    it('respects ENABLE_CRON_JOBS=false and handles invalid config without throwing', async () => {
      const dummyJob = {
        name: 'dummy',
        scheduleKey: 'healthCheck',
        description: 'Dummy job',
        run: async () => ({ ok: true }),
      };

      const disabledSvc = createCronService({
        jobs: [dummyJob],
        env: { NODE_ENV: 'production', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'disabled-1' },
        loggerFn: () => {},
      });
      activeServices.push(disabledSvc);

      const disabledRes = disabledSvc.start();
      assert.equal(disabledRes.started, false);
      assert.equal(disabledRes.reason, 'disabled');
      assert.equal(disabledSvc.getStatus().started, false);
      assert.equal(disabledSvc.getStatus().jobs[0].nextRun, null);

      const invalidSvc = createCronService({
        jobs: [dummyJob],
        env: { NODE_ENV: 'production', ENABLE_CRON_JOBS: 'true', CRON_TIMEZONE: 'Mars/Base' },
        loggerFn: () => {},
      });
      activeServices.push(invalidSvc);

      const invalidRes = invalidSvc.start();
      assert.equal(invalidRes.started, false);
      assert.equal(invalidRes.reason, 'invalid_config');
      assert.ok(Array.isArray(invalidRes.errors) && invalidRes.errors.length > 0);
      assert.ok(invalidSvc.getStatus().configErrors.length > 0);
    });

    it('starts idempotently, reports UTC nextRun, executes on a 6-field cron tick, and drains on stop', async () => {
      let tickCount = 0;
      let finishSlow;
      let slowStarted = false;

      const jobs = [
        {
          name: 'ticker',
          scheduleKey: 'healthCheck',
          description: 'Fast tick job',
          run: async () => {
            tickCount += 1;
            return { tickCount };
          },
        },
        {
          name: 'slowJob',
          scheduleKey: 'cleanup',
          description: 'Slow drain job',
          run: async () => {
            slowStarted = true;
            await new Promise((resolve) => {
              finishSlow = resolve;
            });
            return { done: true };
          },
        },
      ];

      const svc = createCronService({
        jobs,
        env: {
          NODE_ENV: 'production',
          ENABLE_CRON_JOBS: 'true',
          CRON_TIMEZONE: 'UTC',
          CRON_INSTANCE_ID: 'tick-inst',
          CRON_HEALTH_CHECK_SCHEDULE: '*/1 * * * * *',
          CRON_CLEANUP_SCHEDULE: '0 3 * * *',
        },
        loggerFn: () => {},
      });
      activeServices.push(svc);

      const firstStart = svc.start();
      assert.equal(firstStart.started, true);
      assert.equal(firstStart.jobCount, 2);

      const secondStart = svc.start();
      assert.equal(secondStart.started, true);
      assert.equal(secondStart.alreadyStarted, true);
      assert.equal(secondStart.jobCount, 2);

      const status = svc.getStatus();
      assert.equal(status.started, true);
      assert.equal(status.timezone, 'UTC');
      const tickerSnap = status.jobs.find((j) => j.name === 'ticker');
      assert.ok(tickerSnap.nextRun && tickerSnap.nextRun.endsWith('Z'));

      await waitForCondition(() => tickCount >= 1, 3500);
      assert.ok(tickCount >= 1);

      const slowPromise = svc.runJobNow('slowJob');
      await waitForCondition(() => slowStarted, 1500);

      // Overlapping in-process run is skipped
      const overlap = await svc.runJobNow('slowJob');
      assert.equal(overlap.status, 'skipped');
      assert.equal(overlap.skipReason, 'already_running');

      const stopPromise = svc.stop(3000);
      setTimeout(() => finishSlow(), 80);
      const stopRes = await stopPromise;
      const slowRes = await slowPromise;

      assert.equal(stopRes.stopped, true);
      assert.equal(stopRes.drained, true);
      assert.equal(stopRes.timedOut, false);
      assert.equal(slowRes.status, 'succeeded');
      assert.equal(svc.getStatus().started, false);
    });

    it('isolates failing jobs and persists redacted JobExecutionLog entries', async () => {
      const svc = createCronService({
        jobs: [
          {
            name: 'failingJob',
            scheduleKey: 'cleanup',
            description: 'Always fails with secrets',
            run: async () => {
              const err = new Error(
                'boom xkeysib-secret123456 sk-openai987654 mongodb+srv://u:p@host/db'
              );
              err.code = 'BOOM';
              throw err;
            },
          },
          {
            name: 'healthyJob',
            scheduleKey: 'statistics',
            description: 'Always succeeds',
            run: async () => ({ ok: true }),
          },
        ],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'iso-inst' },
        loggerFn: () => {},
      });
      activeServices.push(svc);

      const failRes = await svc.runJobNow('failingJob');
      const okRes = await svc.runJobNow('healthyJob');

      assert.equal(failRes.status, 'failed');
      assert.equal(failRes.errorCode, 'BOOM');
      assert.equal(failRes.errorMessage.includes('secret123456'), false);
      assert.equal(failRes.errorMessage.includes('openai987654'), false);
      assert.equal(failRes.errorMessage.includes('u:p@host'), false);
      assert.equal(okRes.status, 'succeeded');

      const failLog = await JobExecutionLog.findOne({ runId: failRes.runId }).lean();
      assert.ok(failLog);
      assert.equal(failLog.status, 'failed');
      assert.equal(failLog.errorMessage.includes('secret123456'), false);
      assert.equal(failLog.errorMessage.includes('openai987654'), false);
    });

    it('enforces distributed locking, owner-checked release, and expired lock takeover', async () => {
      let releaseGate;
      let startedCount = 0;
      const sharedJob = {
        name: 'sharedJob',
        scheduleKey: 'cleanup',
        description: 'Distributed lock test job',
        run: async () => {
          startedCount += 1;
          await new Promise((resolve) => {
            releaseGate = resolve;
          });
          return { ok: true };
        },
      };

      const svcA = createCronService({
        jobs: [sharedJob],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'inst-a' },
        loggerFn: () => {},
      });
      const svcB = createCronService({
        jobs: [sharedJob],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'inst-b' },
        loggerFn: () => {},
      });
      activeServices.push(svcA, svcB);

      const runA = svcA.runJobNow('sharedJob');
      await waitForCondition(() => startedCount === 1, 1500);

      const resB = await svcB.runJobNow('sharedJob');
      assert.equal(resB.status, 'skipped');
      assert.equal(resB.skipReason, 'lock_held');

      // Simulate another owner hijacking the lock before A finishes; A must not clobber it
      await JobLock.updateOne(
        { jobName: 'sharedJob' },
        {
          $set: {
            ownerId: 'foreign-owner:999',
            expiresAt: new Date(Date.now() + 60_000),
          },
        }
      );

      releaseGate();
      const resA = await runA;
      assert.equal(resA.status, 'succeeded');

      const afterRelease = await JobLock.findOne({ jobName: 'sharedJob' }).lean();
      assert.equal(afterRelease.ownerId, 'foreign-owner:999');

      // Expire the lock and verify inst-b can take it over cleanly
      await JobLock.updateOne(
        { jobName: 'sharedJob' },
        { $set: { expiresAt: new Date(Date.now() - 5000) } }
      );
      const runB2 = svcB.runJobNow('sharedJob');
      await waitForCondition(() => startedCount === 2, 1500);
      releaseGate();
      const resB2 = await runB2;
      assert.equal(resB2.status, 'succeeded');

      const finalLock = await JobLock.findOne({ jobName: 'sharedJob' }).lean();
      assert.equal(finalLock.ownerId, null);
      assert.equal(finalLock.lastStatus, 'succeeded');
    });

    it('skips DB-dependent jobs when disconnected while allowing healthCheck to run unlocked', async () => {
      const fakeMongoose = { connection: { readyState: 0 } };
      let healthRan = false;
      let dbJobRan = false;

      const svc = createCronService({
        jobs: [
          {
            name: 'statistics',
            scheduleKey: 'statistics',
            run: async () => {
              dbJobRan = true;
              return { ok: true };
            },
          },
          {
            name: 'healthCheck',
            scheduleKey: 'healthCheck',
            run: async () => {
              healthRan = true;
              return { status: 'degraded', issues: ['db_disconnected'] };
            },
          },
        ],
        models: { mongoose: fakeMongoose, JobLock, JobExecutionLog },
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'disc-inst' },
        loggerFn: () => {},
      });
      activeServices.push(svc);

      const statRes = await svc.runJobNow('statistics');
      const healthRes = await svc.runJobNow('healthCheck');

      assert.equal(statRes.status, 'skipped');
      assert.equal(statRes.skipReason, 'db_disconnected');
      assert.equal(dbJobRan, false);
      assert.equal(healthRes.status, 'succeeded');
      assert.equal(healthRan, true);
      assert.equal(svc.getStatus().lastHealth.status, 'degraded');
    });
  });

  describe('dailyReminderJob', () => {
    const fixedNow = new Date('2026-06-15T09:00:00.000Z');
    const inWindow = new Date(fixedNow.getTime() - 48 * HOUR_MS);
    const tooRecent = new Date(fixedNow.getTime() - 2 * HOUR_MS);
    const tooOld = new Date(fixedNow.getTime() - 30 * DAY_MS);
    const configuredEnv = {
      BREVO_API_KEY: 'xkeysib-reminder-test-key-1234',
      BREVO_SENDER_EMAIL: 'noreply@careerforge.example',
      BREVO_SENDER_NAME: 'AI CareerForge',
      FRONTEND_URL: 'https://app.careerforge.example',
      API_PUBLIC_URL: 'https://api.careerforge.example',
      UNSUBSCRIBE_SECRET: 'reminder-unsub-secret',
    };

    it('skips cleanly when Brevo is unconfigured and records skipped status in cronService', async () => {
      const user = await seedUser();
      await seedInterview(user._id, { status: 'in-progress', createdAt: inWindow, updatedAt: inWindow });

      const summary = await dailyReminderJob.run({
        now: fixedNow,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 50 },
        options: { env: {} },
      });

      assert.equal(summary.skipped, true);
      assert.equal(summary.emailConfigured, false);
      assert.equal(summary.reason, 'email_not_configured');
      assert.equal(summary.sent, 0);
      assert.equal(await ReminderLog.countDocuments({}), 0);

      const svc = createCronService({
        jobs: [dailyReminderJob],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'rem-skip' },
        loggerFn: () => {},
      });
      activeServices.push(svc);
      const runRes = await svc.runJobNow('dailyReminder', { now: fixedNow, env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'rem-skip' } });
      assert.equal(runRes.status, 'skipped');
      assert.equal(runRes.skipReason, 'email_not_configured');

      const logDoc = await JobExecutionLog.findOne({ runId: runRes.runId }).lean();
      assert.ok(logDoc);
      assert.equal(logDoc.status, 'skipped');
      assert.equal(logDoc.skipReason, 'email_not_configured');
    });

    it('sends escaped digest with RFC 8058 headers, honors opt-out, includes legacy users, and deduplicates', async () => {
      const activeUser = await seedUser({
        name: '<script>Alice</script>',
        email: 'alice@example.com',
        emailRemindersEnabled: true,
      });
      const legacyUser = await seedUser({
        name: 'Legacy User',
        email: 'legacy@example.com',
        emailRemindersEnabled: 'OMIT',
      });
      const optedOutUser = await seedUser({
        name: 'Opted Out',
        email: 'out@example.com',
        emailRemindersEnabled: false,
      });
      const outOfWindowUser = await seedUser({
        name: 'Too New Or Old',
        email: 'window@example.com',
        emailRemindersEnabled: true,
      });

      await seedInterview(activeUser._id, { status: 'in-progress', createdAt: inWindow, updatedAt: inWindow });
      await seedResume(activeUser._id, { improvedVersion: null, createdAt: inWindow });
      await seedResume(legacyUser._id, { improvedVersion: null, createdAt: inWindow });
      await seedInterview(optedOutUser._id, { status: 'in-progress', createdAt: inWindow, updatedAt: inWindow });
      await seedInterview(outOfWindowUser._id, { status: 'in-progress', createdAt: tooRecent, updatedAt: tooRecent });
      await seedResume(outOfWindowUser._id, { improvedVersion: null, createdAt: tooOld });

      const calls = [];
      const fetchImpl = async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        return { ok: true, status: 201, json: async () => ({ messageId: `msg-${calls.length}` }) };
      };

      const drySummary = await dailyReminderJob.run({
        now: fixedNow,
        dryRun: true,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 50 },
        options: { env: configuredEnv, fetchImpl },
      });
      assert.equal(drySummary.dryRun, true);
      assert.equal(drySummary.eligibleUsers, 2);
      assert.equal(drySummary.wouldSend, 2);
      assert.equal(calls.length, 0);
      assert.equal(await ReminderLog.countDocuments({}), 0);

      const summary = await dailyReminderJob.run({
        now: fixedNow,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 50 },
        options: { env: configuredEnv, fetchImpl },
      });
      assert.equal(summary.eligibleUsers, 2);
      assert.equal(summary.sent, 2);
      assert.equal(summary.failed, 0);
      assert.equal(calls.length, 2);

      const aliceCall = calls.find((c) => c.body.to[0].email === 'alice@example.com');
      assert.ok(aliceCall);
      assert.equal(aliceCall.body.htmlContent.includes('<script>'), false);
      assert.equal(aliceCall.body.htmlContent.includes('&lt;script&gt;Alice&lt;/script&gt;'), true);
      assert.match(aliceCall.body.headers['List-Unsubscribe'], /^<https:\/\/api\.careerforge\.example\/api\/auth\/unsubscribe\?token=.+>$/);
      assert.equal(aliceCall.body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');

      const legacyCall = calls.find((c) => c.body.to[0].email === 'legacy@example.com');
      assert.ok(legacyCall);

      // Re-run on same UTC day sends zero duplicates
      const dupSummary = await dailyReminderJob.run({
        now: fixedNow,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 50 },
        options: { env: configuredEnv, fetchImpl },
      });
      assert.equal(dupSummary.sent, 0);
      assert.equal(dupSummary.alreadyProcessed, 2);
      assert.equal(calls.length, 2);
    });

    it('retries failed logs up to 3 attempts, respects batch size without starvation, and isolates errors', async () => {
      const u1 = await seedUser({ email: 'u1@example.com' });
      const u2 = await seedUser({ email: 'u2@example.com' });
      const u3 = await seedUser({ email: 'u3@example.com' });
      const u4 = await seedUser({ email: 'u4@example.com' });
      for (const u of [u1, u2, u3, u4]) {
        await seedResume(u._id, { improvedVersion: null, createdAt: inWindow });
      }

      // u1 already sent today; u2 failed with 2 attempts (retryable once); u3 failed with 3 attempts (terminal)
      await ReminderLog.create([
        { userId: u1._id, date: '2026-06-15', type: 'daily_digest', status: 'sent', attempts: 1, sentAt: fixedNow },
        { userId: u2._id, date: '2026-06-15', type: 'daily_digest', status: 'failed', attempts: 2, reason: 'provider_error_503' },
        { userId: u3._id, date: '2026-06-15', type: 'daily_digest', status: 'failed', attempts: 3, reason: 'provider_error_503' },
      ]);

      // Batch size 1: u1 (sent) and u3 (exhausted) must not starve u2
      const sentEmails = [];
      const firstBatch = await dailyReminderJob.run({
        now: fixedNow,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 1 },
        options: {
          env: configuredEnv,
          fetchImpl: async (_url, init) => {
            const body = JSON.parse(init.body);
            sentEmails.push(body.to[0].email);
            return { ok: true, status: 201, json: async () => ({ messageId: 'retry-ok' }) };
          },
        },
      });
      assert.equal(firstBatch.sent, 1);
      assert.equal(firstBatch.alreadyProcessed, 2);
      assert.equal(firstBatch.deferred, 1);
      assert.deepEqual(sentEmails, ['u2@example.com']);

      const u2Log = await ReminderLog.findOne({ userId: u2._id, date: '2026-06-15' }).lean();
      assert.equal(u2Log.status, 'sent');
      assert.equal(u2Log.attempts, 3);

      // u4 fails on first attempt, verify u4 failure doesn't abort batch when a 5th user succeeds
      const u5 = await seedUser({ email: 'u5@example.com' });
      await seedResume(u5._id, { improvedVersion: null, createdAt: inWindow });

      const mixedSummary = await dailyReminderJob.run({
        now: fixedNow,
        config: { reminderMinIdleHours: 24, reminderMaxAgeDays: 14, reminderBatchSize: 10 },
        options: {
          env: configuredEnv,
          fetchImpl: async (_url, init) => {
            const body = JSON.parse(init.body);
            if (body.to[0].email === 'u4@example.com') {
              return { ok: false, status: 503, text: async () => 'temporary outage' };
            }
            return { ok: true, status: 201, json: async () => ({ messageId: 'u5-ok' }) };
          },
        },
      });
      assert.equal(mixedSummary.failed, 1);
      assert.equal(mixedSummary.sent, 1);
      assert.equal(mixedSummary.alreadyProcessed, 3);
      assert.equal(mixedSummary.status, undefined);
      assert.equal(mixedSummary.errorCode, undefined);
    });

    it('reports failed status + increments JobLock.failureCount on total batch failure and omits http:// FRONTEND_URL in production', async () => {
      const u1 = await seedUser({ name: 'Prod User', email: 'prod1@example.com' });
      await seedResume(u1._id, { improvedVersion: null, createdAt: inWindow });

      const prodEnv = {
        ...configuredEnv,
        NODE_ENV: 'production',
        FRONTEND_URL: 'http://insecure.careerforge.example',
        API_PUBLIC_URL: 'http://insecure-api.careerforge.example',
      };

      const capturedBodies = [];
      const svc = createCronService({
        jobs: [dailyReminderJob],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'rem-fail' },
        loggerFn: () => {},
      });
      activeServices.push(svc);

      const failRun = await svc.runJobNow('dailyReminder', {
        now: fixedNow,
        env: prodEnv,
        fetchImpl: async (_url, init) => {
          capturedBodies.push(JSON.parse(init.body));
          return { ok: false, status: 401, text: async () => 'Unauthorized' };
        },
      });

      assert.equal(capturedBodies.length, 1);
      assert.equal(capturedBodies[0].htmlContent.includes('http://insecure.careerforge.example'), false);
      assert.equal(capturedBodies[0].textContent.includes('http://insecure.careerforge.example'), false);
      assert.equal(capturedBodies[0].headers, undefined);

      assert.equal(failRun.status, 'failed');
      assert.equal(failRun.errorCode, 'email_delivery_failed');
      assert.equal(failRun.summary.status, 'failed');
      assert.equal(failRun.summary.errorCode, 'email_delivery_failed');

      const logDoc = await JobExecutionLog.findOne({ runId: failRun.runId }).lean();
      assert.ok(logDoc);
      assert.equal(logDoc.status, 'failed');
      assert.equal(logDoc.errorCode, 'email_delivery_failed');

      const lockDoc = await JobLock.findOne({ jobName: 'dailyReminder' }).lean();
      assert.ok(lockDoc);
      assert.equal(lockDoc.lastStatus, 'failed');
      assert.ok(lockDoc.failureCount >= 1);
    });
  });

  describe('statisticsJob', () => {
    it('computes exact UTC counts, rounds averages, upserts idempotently, and rejects bad dates', async () => {
      const targetDate = '2026-06-14';
      const now = new Date('2026-06-15T00:15:00.000Z');
      const onDay = new Date('2026-06-14T12:00:00.000Z');
      const priorDay = new Date('2026-06-13T23:59:59.000Z');

      const u1 = await seedUser({ createdAt: onDay, emailRemindersEnabled: true, aiUsageDate: targetDate, aiUsageCount: 2 });
      const u2 = await seedUser({ createdAt: priorDay, emailRemindersEnabled: false, aiUsageDate: targetDate, aiUsageCount: 0 });

      await seedResume(u1._id, {
        createdAt: onDay,
        atsScore: 80,
        aiPowered: true,
        usedFallback: false,
        improvedVersion: { improvedSummary: 'Great', generatedAt: onDay },
        coverLetters: [{ companyName: 'Acme', content: 'Hi' }, { companyName: 'Beta', content: 'Hey' }],
      });
      await seedResume(u1._id, {
        createdAt: onDay,
        atsScore: 71,
        aiPowered: false,
        usedFallback: true,
        improvedVersion: null,
        coverLetters: [],
      });
      await seedResume(u2._id, {
        createdAt: priorDay,
        atsScore: 60,
        aiPowered: false,
        usedFallback: false,
        improvedVersion: null,
        coverLetters: [],
      });

      await seedInterview(u1._id, { status: 'completed', overallScore: 85, createdAt: onDay, updatedAt: onDay });
      await seedInterview(u1._id, { status: 'completed', overallScore: 70, createdAt: priorDay, updatedAt: onDay });
      await seedInterview(u2._id, { status: 'in-progress', overallScore: 0, createdAt: onDay, updatedAt: onDay });

      await ReminderLog.create([
        { userId: u1._id, date: targetDate, type: 'daily_digest', status: 'sent', attempts: 1, sentAt: onDay },
        { userId: u2._id, date: targetDate, type: 'daily_digest', status: 'skipped', attempts: 1 },
      ]);

      const dry = await statisticsJob.run({ now, dryRun: true });
      assert.equal(dry.date, targetDate);
      assert.equal(dry.dryRun, true);
      assert.equal(await DailyStatistic.countDocuments({}), 0);

      const first = await statisticsJob.run({ now });
      const second = await statisticsJob.run({ now, options: { date: targetDate } });

      assert.equal(await DailyStatistic.countDocuments({ date: targetDate }), 1);
      assert.deepEqual(first.users, {
        total: 2,
        newOnDate: 1,
        optedOutOfReminders: 1,
        activeAiUsersOnDate: 1,
      });
      assert.deepEqual(first.resumes, {
        total: 3,
        createdOnDate: 2,
        avgAtsScore: 70.33,
        aiPoweredOnDate: 1,
        fallbackOnDate: 1,
        withImprovedVersion: 1,
        totalCoverLetters: 2,
      });
      assert.deepEqual(first.interviews, {
        total: 3,
        createdOnDate: 2,
        completedOnDate: 2,
        inProgressTotal: 1,
        avgCompletedScore: 77.5,
      });
      assert.deepEqual(first.reminders, {
        sentOnDate: 1,
        skippedOnDate: 1,
        failedOnDate: 0,
      });
      assert.deepEqual(second.resumes, first.resumes);

      await assert.rejects(
        () => statisticsJob.run({ now, options: { date: '2026-02-30' } }),
        /options\.date/
      );
    });
  });

  describe('cleanupJob', () => {
    it('deletes only expired non-running locks, old logs, and old regular temp files; preserves core data and supports dryRun', async () => {
      const now = new Date('2026-06-15T03:00:00.000Z');
      const user = await seedUser();
      await seedResume(user._id);
      await seedInterview(user._id);
      await DailyStatistic.create({ date: '2026-06-14', timezone: 'UTC' });

      await JobLock.create([
        { jobName: 'oldIdle', lastStatus: 'succeeded', expiresAt: new Date(now.getTime() - 2 * HOUR_MS) },
        { jobName: 'recentExpired', lastStatus: 'succeeded', expiresAt: new Date(now.getTime() - 30 * 60 * 1000) },
        { jobName: 'expiredRunning', lastStatus: 'running', expiresAt: new Date(now.getTime() - 3 * HOUR_MS) },
      ]);

      await JobExecutionLog.collection.insertMany([
        { jobName: 'a', runId: 'old-exec', instanceId: 'i', trigger: 'manual', status: 'succeeded', startedAt: new Date(now.getTime() - 40 * DAY_MS), finishedAt: new Date(now.getTime() - 40 * DAY_MS), durationMs: 10 },
        { jobName: 'a', runId: 'new-exec', instanceId: 'i', trigger: 'manual', status: 'succeeded', startedAt: new Date(now.getTime() - 2 * DAY_MS), finishedAt: new Date(now.getTime() - 2 * DAY_MS), durationMs: 10 },
      ]);

      await ReminderLog.collection.insertMany([
        { userId: user._id, date: '2026-01-01', type: 'daily_digest', status: 'sent', attempts: 1, createdAt: new Date(now.getTime() - 100 * DAY_MS), updatedAt: new Date(now.getTime() - 100 * DAY_MS) },
        { userId: user._id, date: '2026-06-10', type: 'daily_digest', status: 'sent', attempts: 1, createdAt: new Date(now.getTime() - 5 * DAY_MS), updatedAt: new Date(now.getTime() - 5 * DAY_MS) },
      ]);

      const uploadsDir = makeTempDir('careerforge-cleanup-');
      tempDirs.push(uploadsDir);
      const oldFile = path.join(uploadsDir, 'orphan-old.pdf');
      const freshFile = path.join(uploadsDir, 'orphan-fresh.pdf');
      const gitkeep = path.join(uploadsDir, '.gitkeep');
      const subDir = path.join(uploadsDir, 'nested');
      fs.writeFileSync(oldFile, 'old');
      fs.writeFileSync(freshFile, 'fresh');
      fs.writeFileSync(gitkeep, '');
      fs.mkdirSync(subDir);

      const oldTime = new Date(now.getTime() - 48 * HOUR_MS);
      const freshTime = new Date(now.getTime() - 2 * HOUR_MS);
      fs.utimesSync(oldFile, oldTime, oldTime);
      fs.utimesSync(gitkeep, oldTime, oldTime);
      fs.utimesSync(freshFile, freshTime, freshTime);

      const externalTarget = path.join(makeTempDir('careerforge-target-'), 'outside.txt');
      tempDirs.push(path.dirname(externalTarget));
      fs.writeFileSync(externalTarget, 'keep me');
      fs.utimesSync(externalTarget, oldTime, oldTime);
      const linkPath = path.join(uploadsDir, 'symlink-outside.pdf');
      let symlinkCreated = false;
      try {
        fs.symlinkSync(externalTarget, linkPath, 'file');
        symlinkCreated = true;
      } catch {
        // Windows without Developer Mode / admin rights may reject file symlinks.
      }

      const config = { logRetentionDays: 30, reminderRetentionDays: 90, uploadMaxAgeHours: 24 };
      const dryRes = await cleanupJob.run({ now, dryRun: true, config, options: { uploadsDir } });
      assert.equal(dryRes.dryRun, true);
      assert.equal(dryRes.deletedJobLocks, 1);
      assert.equal(dryRes.deletedExecutionLogs, 1);
      assert.equal(dryRes.deletedReminderLogs, 1);
      assert.equal(dryRes.deletedTempFiles, 1);
      assert.equal(fs.existsSync(oldFile), true);
      assert.equal(await JobLock.countDocuments({}), 3);

      const runRes = await cleanupJob.run({ now, dryRun: false, config, options: { uploadsDir } });
      assert.equal(runRes.deletedJobLocks, 1);
      assert.equal(runRes.deletedExecutionLogs, 1);
      assert.equal(runRes.deletedReminderLogs, 1);
      assert.equal(runRes.deletedTempFiles, 1);
      assert.equal(runRes.skippedFiles, symlinkCreated ? 3 : 2);

      assert.equal(await JobLock.countDocuments({ jobName: 'oldIdle' }), 0);
      assert.equal(await JobLock.countDocuments({ jobName: 'recentExpired' }), 1);
      assert.equal(await JobLock.countDocuments({ jobName: 'expiredRunning' }), 1);
      assert.equal(await JobExecutionLog.countDocuments({ runId: 'new-exec' }), 1);
      assert.equal(await ReminderLog.countDocuments({ date: '2026-06-10' }), 1);
      assert.equal(fs.existsSync(oldFile), false);
      assert.equal(fs.existsSync(freshFile), true);
      assert.equal(fs.existsSync(gitkeep), true);
      assert.equal(fs.existsSync(subDir), true);
      assert.equal(fs.existsSync(externalTarget), true);
      if (symlinkCreated) {
        assert.equal(fs.lstatSync(linkPath).isSymbolicLink(), true);
      }

      // Core collections untouched
      assert.equal(await User.countDocuments({}), 1);
      assert.equal(await ResumeAnalysis.countDocuments({}), 1);
      assert.equal(await Interview.countDocuments({}), 1);
      assert.equal(await DailyStatistic.countDocuments({}), 1);
    });
  });

  describe('maintenanceJob', () => {
    it('clears stale leases, resets expired lockouts, recovers stuck locks (not maintenance), and supports dryRun', async () => {
      const now = new Date('2026-06-15T02:30:00.000Z');
      const stale = new Date(now.getTime() - 20 * 60 * 1000);
      const fresh = new Date(now.getTime() - 2 * 60 * 1000);

      const lockedExpiredUser = await seedUser({
        failedLoginAttempts: 10,
        lockUntil: new Date(now.getTime() - 1000),
      });
      const lockedActiveUser = await seedUser({
        failedLoginAttempts: 10,
        lockUntil: new Date(now.getTime() + 60_000),
      });

      const staleResume = await seedResume(lockedExpiredUser._id, { improvingAt: stale });
      const freshResume = await seedResume(lockedExpiredUser._id, { improvingAt: fresh });

      const interview = await seedInterview(lockedExpiredUser._id, {
        questions: [
          { question: 'Q1', evaluatingAt: stale },
          { question: 'Q2', evaluatingAt: fresh },
        ],
      });

      await JobLock.create([
        { jobName: 'dailyReminder', ownerId: 'dead-1', lastStatus: 'running', expiresAt: stale },
        { jobName: 'maintenance', ownerId: 'self-1', lastStatus: 'running', expiresAt: stale },
      ]);

      const dry = await maintenanceJob.run({
        now,
        dryRun: true,
        config: { staleLeaseMinutes: 10 },
      });
      assert.equal(dry.dryRun, true);
      assert.equal(dry.clearedResumeLeases, 1);
      assert.equal(dry.clearedInterviewLeases, 1);
      assert.equal(dry.clearedExpiredLockouts, 1);
      assert.equal(dry.recoveredExpiredLocks, 1);
      assert.equal(dry.previousDayStatsPresent, false);

      // Verify dryRun mutated nothing
      assert.ok((await ResumeAnalysis.findById(staleResume._id).select('+improvingAt').lean()).improvingAt);
      assert.equal((await JobLock.findOne({ jobName: 'dailyReminder' }).lean()).lastStatus, 'running');

      const real = await maintenanceJob.run({
        now,
        dryRun: false,
        config: { staleLeaseMinutes: 10 },
      });
      assert.equal(real.clearedResumeLeases, 1);
      assert.equal(real.clearedInterviewLeases, 1);
      assert.equal(real.clearedExpiredLockouts, 1);
      assert.equal(real.recoveredExpiredLocks, 1);
      assert.equal(real.previousDayStatsPresent, false);

      const dbStaleResume = await ResumeAnalysis.findById(staleResume._id).select('+improvingAt').lean();
      const dbFreshResume = await ResumeAnalysis.findById(freshResume._id).select('+improvingAt').lean();
      assert.equal(dbStaleResume.improvingAt, undefined);
      assert.ok(dbFreshResume.improvingAt instanceof Date);

      const dbInterview = await Interview.findById(interview._id).select('+questions.evaluatingAt').lean();
      assert.equal(dbInterview.questions[0].evaluatingAt, undefined);
      assert.ok(dbInterview.questions[1].evaluatingAt instanceof Date);

      const dbExpiredUser = await User.findById(lockedExpiredUser._id).select('+failedLoginAttempts +lockUntil').lean();
      const dbActiveUser = await User.findById(lockedActiveUser._id).select('+failedLoginAttempts +lockUntil').lean();
      assert.equal(dbExpiredUser.failedLoginAttempts, 0);
      assert.equal(dbExpiredUser.lockUntil, undefined);
      assert.equal(dbActiveUser.failedLoginAttempts, 10);
      assert.ok(dbActiveUser.lockUntil instanceof Date);

      const recovered = await JobLock.findOne({ jobName: 'dailyReminder' }).lean();
      const selfLock = await JobLock.findOne({ jobName: 'maintenance' }).lean();
      assert.equal(recovered.lastStatus, 'failed');
      assert.equal(recovered.lastError, 'lease_expired_recovered');
      assert.equal(recovered.ownerId, null);
      assert.equal(selfLock.lastStatus, 'running');

      await DailyStatistic.create({ date: '2026-06-14', timezone: 'UTC' });
      const checkStats = await maintenanceJob.run({ now, dryRun: true, config: { staleLeaseMinutes: 10 } });
      assert.equal(checkStats.previousDayStatsPresent, true);
    });
  });

  describe('healthCheckJob', () => {
    it('reports ok when clean, detects stale leases and recent failures, and leaks no secrets', async () => {
      const now = new Date('2026-06-15T12:00:00.000Z');
      const secretEnv = {
        OPENAI_API_KEY: 'sk-healthsecret123456',
        BREVO_API_KEY: 'xkeysib-healthsecret123456',
        BREVO_SENDER_EMAIL: 'sender@careerforge.example',
        UNSUBSCRIBE_SECRET: 'unsub-health-secret',
      };

      const ok = await healthCheckJob.run({
        now,
        config: { enabled: true, staleLeaseMinutes: 10 },
        options: { env: secretEnv },
      });
      assert.equal(ok.status, 'ok');
      assert.deepEqual(ok.issues, []);
      assert.equal(ok.db.pingOk, true);
      assert.equal(ok.db.connected, true);
      assert.equal(typeof ok.memory.heapUsedPct, 'number');
      assert.equal(ok.services.openaiConfigured, true);
      assert.equal(ok.services.email.configured, true);
      assert.equal(ok.services.email.hasApiKey, true);
      assert.equal(ok.services.unsubscribeConfigured, true);
      assert.equal(ok.services.cronEnabled, true);

      const svc = createCronService({
        jobs: [healthCheckJob],
        env: { NODE_ENV: 'test', ENABLE_CRON_JOBS: 'false', CRON_INSTANCE_ID: 'hc-inst' },
        loggerFn: () => {},
      });
      activeServices.push(svc);
      const hcRun = await svc.runJobNow('healthCheck', { now, env: secretEnv });
      assert.equal(hcRun.summary.services.email.hasApiKey, true);
      const hcLog = await JobExecutionLog.findOne({ runId: hcRun.runId }).lean();
      assert.ok(hcLog);
      assert.equal(hcLog.summary.services.email.hasApiKey, true);

      const serialized = JSON.stringify(ok);
      for (const secret of Object.values(secretEnv)) {
        assert.equal(serialized.includes(secret), false, `healthCheck leaked ${secret}`);
      }

      const user = await seedUser();
      await seedResume(user._id, { improvingAt: new Date(now.getTime() - 25 * 60 * 1000) });
      await JobExecutionLog.create({
        jobName: 'cleanup',
        runId: 'recent-fail-1',
        instanceId: 'i1',
        trigger: 'schedule',
        status: 'failed',
        startedAt: new Date(now.getTime() - HOUR_MS),
        finishedAt: new Date(now.getTime() - HOUR_MS + 100),
        durationMs: 100,
      });

      const degraded = await healthCheckJob.run({
        now,
        config: { enabled: false, staleLeaseMinutes: 10 },
        options: { env: {} },
      });
      assert.equal(degraded.status, 'degraded');
      assert.ok(degraded.issues.includes('stale_leases_detected'));
      assert.ok(degraded.issues.includes('recent_job_failures'));
      assert.equal(degraded.diagnostics.staleResumeLeases, 1);
      assert.equal(degraded.diagnostics.recentFailedJobs24h, 1);
    });

    it('handles disconnected MongoDB state without throwing', async () => {
      const conn = mongoose.connection;
      const origDesc = Object.getOwnPropertyDescriptor(conn, 'readyState');
      Object.defineProperty(conn, 'readyState', { value: 0, configurable: true });
      try {
        const res = await healthCheckJob.run({ config: { enabled: false }, options: { env: {} } });
        assert.equal(res.status, 'degraded');
        assert.equal(res.db.connected, false);
        assert.equal(res.db.pingOk, false);
        assert.ok(res.issues.includes('db_disconnected'));
      } finally {
        if (origDesc) {
          Object.defineProperty(conn, 'readyState', origDesc);
        } else {
          delete conn.readyState;
        }
      }
    });
  });

  describe('CLI scripts/runJob.js', () => {
    const cliEnv = {
      ...process.env,
      NODE_ENV: 'test',
      MONGODB_URI: TEST_MONGODB_URI,
      ENABLE_CRON_JOBS: 'false',
      BREVO_API_KEY: '',
      BREVO_SENDER_EMAIL: '',
      OPENAI_API_KEY: '',
    };

    it('supports list (exit 0), rejects unknown job (exit 1), and runs statistics --dry-run on test DB', async () => {
      const listRes = await execFileAsync(process.execPath, [RUN_JOB_SCRIPT, 'list'], {
        cwd: BACKEND_ROOT,
        env: cliEnv,
      });
      const listJson = JSON.parse(listRes.stdout);
      assert.equal(listJson.timezone, 'UTC');
      assert.deepEqual(
        listJson.jobs.map((j) => j.name),
        ['dailyReminder', 'cleanup', 'statistics', 'healthCheck', 'maintenance']
      );

      await assert.rejects(
        () =>
          execFileAsync(process.execPath, [RUN_JOB_SCRIPT, 'doesNotExist'], {
            cwd: BACKEND_ROOT,
            env: cliEnv,
          }),
        (err) => err.code === 1 && /Unknown job/.test(err.stderr)
      );

      const statRes = await execFileAsync(
        process.execPath,
        [RUN_JOB_SCRIPT, 'statistics', '--dry-run'],
        {
          cwd: BACKEND_ROOT,
          env: cliEnv,
        }
      );
      assert.match(statRes.stdout, /MongoDB Connected: 127\.0\.0\.1\/ai-careerforge-test/);
      const jsonStart = statRes.stdout.indexOf('\n{\n  "ok":');
      assert.ok(jsonStart !== -1, `Expected JSON result block in stdout:\n${statRes.stdout}`);
      const jsonEnd = statRes.stdout.indexOf('\n}\n', jsonStart);
      assert.ok(jsonEnd !== -1, `Expected closing brace for JSON result block in stdout:\n${statRes.stdout}`);
      const statJson = JSON.parse(statRes.stdout.slice(jsonStart + 1, jsonEnd + 2));
      assert.equal(statJson.ok, true);
      assert.equal(statJson.result.jobName, 'statistics');
      assert.equal(statJson.result.status, 'succeeded');
      assert.equal(statJson.result.dryRun, true);
      assert.equal(await DailyStatistic.countDocuments({}), 0);
    });
  });
});
