# Automated Cron Jobs Guide

Production documentation for the automated background job system in **AI CareerForge** (`backend/`). Every schedule, environment variable, default, bound, CLI flag, model field, and endpoint in this document reflects the current repository implementation.

> **Security note:** Never commit real API keys, MongoDB URIs, JWT secrets, or `.env` files to version control. Use placeholders in examples and store secrets in your Render dashboard or local `backend/.env`.

---

## 1. What Cron Jobs Are

Cron jobs are scheduled background tasks that run automatically inside the Node.js backend API (`ai-careerforge-api`) without requiring an incoming user request. In AI CareerForge, five automated jobs handle user re-engagement, data retention, daily analytics, runtime health monitoring, and non-destructive operational healing:

- **`dailyReminder`** — Sends daily digest emails via Brevo to opted-in users with unfinished mock interviews or unimproved resume analyses.
- **`cleanup`** — Purges expired non-running job locks, aged execution/reminder logs, and orphaned temporary uploads.
- **`statistics`** — Computes and stores yesterday's UTC platform metrics in `DailyStatistic`.
- **`healthCheck`** — Probes MongoDB connectivity/latency, heap usage, non-secret service readiness flags, stale leases, and recent job failures.
- **`maintenance`** — Clears stale AI leases, resets expired login lockouts, recovers stuck job locks, and checks whether the previous UTC day's statistics snapshot exists.

### Why Backend-Only on Render (Not the Vercel Frontend)

The React/Vite frontend deployed on Vercel (`https://ai-resume-analyser-silk-theta.vercel.app`) is a static Single-Page Application (SPA) built from `frontend/`. It has no persistent Node.js runtime, no MongoDB connection, and no access to private server credentials (`MONGODB_URI`, `JWT_SECRET`, `BREVO_API_KEY`, `UNSUBSCRIBE_SECRET`).

All cron scheduling, distributed locking, database writes, and transactional email delivery run exclusively inside the Express backend (`backend/`, deployed on Render as `ai-careerforge-api`).

---

## 2. How the Cron Architecture Works

### Execution Flow

```mermaid
flowchart TD
    Boot["server.js startup"] --> Env["validateEnv()"]
    Env --> DB["connectDB() (Mongoose 8)"]
    DB --> Listen["app.listen(PORT)"]
    Listen --> Start["startCronService()"]

    Start --> Validate{"validateCronConfig()"}
    Validate -- "Invalid" --> LogInvalid["Log cron_invalid_config (API stays up)"]
    Validate -- "ENABLE_CRON_JOBS=false" --> LogDisabled["Log cron_disabled (API stays up)"]
    Validate -- "Valid & enabled" --> Schedule["node-cron v4 schedule (noOverlap: true, timezone)"]

    Schedule --> Guard{"In-process runningJobs Map?"}
    CLI["scripts/runJob.js (manual)"] --> Guard
    Guard -- "Already running" --> SkipLocal["Log already_running + persist skipped log"]
    Guard -- "Free" --> DbCheck{"MongoDB connected?"}

    DbCheck -- "No & not healthCheck" --> SkipDB["Log db_disconnected + return skipped"]
    DbCheck -- "Yes (or healthCheck)" --> Lock["Acquire MongoDB JobLock lease + renewal timer"]

    Lock -- "lock_held" --> SkipLock["Log lock_held + persist skipped log"]
    Lock -- "Acquired" --> Run["Execute job.run(ctx)"]

    Run --> Release["Owner-checked JobLock release"]
    Release --> ExecLog["Persist JobExecutionLog"]
    ExecLog --> Structured["Emit redacted JSON log (scope: cron)"]

    Run -. "dailyReminder only" .-> Brevo["Brevo REST API v3 (fetch)"]
    Brevo -. "List-Unsubscribe headers" .-> Unsub["POST /api/auth/unsubscribe (HMAC token)"]
    Profile["PATCH /api/auth/profile"] -. "emailRemindersEnabled" .-> UserCol["User collection"]
    Unsub -. "emailRemindersEnabled: false" .-> UserCol
```

### Server Lifecycle & Graceful Shutdown (`backend/server.js`)

Startup executes in this order:

1. `attachProcessHandlers()` registers listeners for `SIGTERM`, `SIGINT`, `unhandledRejection`, and `uncaughtException`.
2. `validateEnv()` verifies required backend env vars (`MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL` in production, `TRUST_PROXY`, `PORT`, rate-limit bounds).
3. `connectDB()` connects Mongoose (`^8.4.1`) with `maxPoolSize: 10`, `connectTimeoutMS: 10000`, `serverSelectionTimeoutMS: 10000`, `socketTimeoutMS: 45000`, and TLS enforced in production.
4. `createApp()` mounts middleware/routes and `app.listen(PORT)` starts accepting traffic (`keepAliveTimeout = 65000`, `headersTimeout = 66000`, `requestTimeout = 75000`).
5. `startCronService()` initializes all 5 jobs inside a `try/catch`. Invalid cron config or scheduler errors are logged and never crash the HTTP API.

Shutdown executes in this order so cron triggers stop immediately and in-flight jobs finish writing locks and logs before the DB closes:

1. A 10-second failsafe timer (`forceTimer.unref()`) ensures the process exits even if a handle hangs.
2. Both `stopCronService(4000)` and HTTP server close start **concurrently** (`Promise.allSettled([httpClosePromise, cronStopPromise])`):
   - `stopCronService(4000)` marks the scheduler as `stopping` (scheduled triggers skip with `shutting_down`), destroys all `node-cron` tasks immediately, and drains in-flight `runningJobs` via `Promise.allSettled` for up to `4000 ms` (default timeout is `15000 ms` if called directly). Errors are caught and logged so shutdown never rejects early.
   - The HTTP server stops accepting new connections (`close()` + `closeIdleConnections()`, with a 5-second fallback to `closeAllConnections()`).
   - Running both concurrently caps the combined wait at `max(5000, 4000) ms` instead of `9000 ms`, leaving ~5 seconds for database teardown inside the 10-second force timer.
3. `disconnectDB()` closes the Mongoose connection.
4. The process exits cleanly (or with code `1` on errors/fatal signals).

### Scheduling, Overlap Protection & Distributed Locking (`backend/services/cronService.js`)

- **Scheduler engine:** `node-cron` `^4.7.0`, registered per job with `{ timezone: config.timezone, name: job.name, noOverlap: true }`.
- **In-process overlap guard:** An active `runningJobs` `Map` prevents concurrent executions of the same job inside one Node process (for example, a manual run overlapping a scheduled tick). Overlapping calls skip with `skipReason: 'already_running'` and persist a `skipped` `JobExecutionLog`.
- **MongoDB distributed lock (`JobLock`):**
  - **Atomic acquire:** `findOneAndUpdate` with `upsert: true` matching `{ jobName, $or: [{ ownerId: null }, { expiresAt: null }, { expiresAt: { $lte: now } }] }`. A unique index on `jobName` ensures only one instance wins; duplicate-key errors (`11000`) return `lock_held`.
  - **Owner identity:** `<instanceId>:<runId>` (capped at 160 chars), where `runId` is `<safeJob>-<uuid>` (max 120 chars) and the default `instanceId` derives from `RENDER_INSTANCE_ID` (or `os.hostname()`), `process.pid`, and an 8-char UUID suffix.
  - **Lease renewal:** While a job runs, an unref'd interval renews `expiresAt` every `max(10000 ms, floor(CRON_LOCK_TTL_MS / 3))` matching `{ jobName, ownerId: runOwnerId }`. If renewal no longer matches, the service marks `lockLost = true` and emits `job_lock_lost`.
  - **Owner-checked release:** On completion or error, `releaseLock` updates only `{ jobName, ownerId: runOwnerId }`, clearing `ownerId`, `lockedAt`, and `expiresAt`, setting `lastFinishedAt`, `lastDurationMs`, `lastStatus`, and `lastError` (and incrementing `failureCount` on `failed`). A slow instance whose lease expired cannot overwrite another instance's lock.
  - **Disconnected DB behavior:** If MongoDB is disconnected (`readyState !== 1`), `dailyReminder`, `cleanup`, `statistics`, and `maintenance` skip with `skipReason: 'db_disconnected'`. Only `healthCheck` still runs unlocked so it can observe and log `db_disconnected` / `degraded`. If lock acquisition throws on a non-health job, it logs `LOCK_ACQUIRE_ERROR` and fails cleanly.
- **Execution log (`JobExecutionLog`):** Every executed or skipped run (when MongoDB is connected, except `db_disconnected` skips) is recorded with `jobName`, unique `runId`, `instanceId`, `trigger` (`schedule` | `manual`), `status` (`succeeded` | `failed` | `skipped`), `skipReason`, `startedAt`, `finishedAt`, `durationMs`, redacted `summary`, `errorCode`, and `errorMessage`. Jobs can report outcome statuses via their return value: `skipped: true` / `status: 'skipped'` records `'skipped'`, and `status: 'failed'` records `'failed'` (incrementing `JobLock.failureCount`, setting `JobLock.lastStatus = 'failed'` and `lastError`, and causing `scripts/runJob.js` to exit `1`).

### MongoDB Collections & Indexes

| Model | Collection | Key Indexes | Used By |
| --- | --- | --- | --- |
| `JobLock` | `joblocks` | `jobName` (unique), `{ expiresAt: 1 }` | Scheduler, `cleanup`, `healthCheck`, `maintenance` |
| `JobExecutionLog` | `jobexecutionlogs` | `runId` (unique), `{ jobName: 1, startedAt: -1 }`, `{ startedAt: 1 }` | Scheduler, `cleanup`, `healthCheck` |
| `ReminderLog` | `reminderlogs` | `{ userId: 1, date: 1, type: 1 }` (unique), `{ date: 1, status: 1 }`, `{ createdAt: 1 }` | `dailyReminder`, `cleanup`, `statistics` |
| `DailyStatistic` | `dailystatistics` | `date` (unique) | `statistics`, `maintenance` |
| `User` | `users` | `email` (unique) | `dailyReminder`, `statistics`, `maintenance`, unsubscribe/profile routes |
| `ResumeAnalysis` | `resumeanalyses` | `{ userId: 1, createdAt: -1 }`, `{ userId: 1, atsScore: -1 }` | `dailyReminder`, `statistics`, `healthCheck`, `maintenance` |
| `Interview` | `interviews` | `{ userId: 1, createdAt: -1 }`, `{ userId: 1, status: 1, createdAt: -1 }` | `dailyReminder`, `statistics`, `healthCheck`, `maintenance` |

### Brevo Transactional Email (`backend/services/emailService.js`)

- Uses Node.js built-in `fetch` (requires Node `>=20.0.0`, no third-party email SDK).
- Calls `POST https://api.brevo.com/v3/smtp/email` with header `api-key: <BREVO_API_KEY>` and `AbortSignal.timeout(10000)` (clamped `100–60000 ms`).
- If `BREVO_API_KEY` is missing or `BREVO_SENDER_EMAIL` is missing/invalid, returns `{ sent: false, skipped: true, reason: 'email_not_configured' }`. It never fakes sends.
- Escapes dynamic template text via `escapeHtml()`, sanitizes up to 5 tags (64 chars each), strips API keys, sender emails, and recipient emails from provider error bodies (`redactProviderError`, max 240 chars), and marks HTTP `429`, `>= 500`, timeouts, and network errors as `retryable: true`.

### Unsubscribe Flow (RFC 8058 One-Click + Profile Opt-Out)

- **Stateless HMAC token (`backend/utils/unsubscribeToken.js`):**
  - Signing key is derived with `HMAC-SHA256(UNSUBSCRIBE_SECRET || JWT_SECRET, 'ai-careerforge-email-unsubscribe-v1')`.
  - Token format: `<base64url(payload)>.<base64url(signature)>`, where `payload` is `{ uid, p: 'email_unsubscribe', iat, exp }`.
  - Default TTL is **30 days** (maximum 90 days); max token length is 512 chars.
  - Verification uses `crypto.timingSafeEqual`, strict canonical base64url checks, purpose/ObjectId/expiration validation, and never throws (returns `null` on invalid or expired input).
- **Email headers:** When `API_PUBLIC_URL` (or fallback `RENDER_EXTERNAL_URL`) is a valid pure URL without credentials, query, or hash (`https://` required when `NODE_ENV=production` unless `requireHttps: false`; `http://` or `https://` outside production), `dailyReminder` builds `<base>/api/auth/unsubscribe?token=<encoded>` and attaches:
  - `List-Unsubscribe: <<unsubscribeUrl>>`
  - `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
- **Public unsubscribe endpoint:** `POST /api/auth/unsubscribe` (protected by `authLimiter`: 20 requests / 15 min) accepts `token` in `req.body.token` (takes precedence when defined) or `req.query.token`. On success it sets `emailRemindersEnabled: false` and `emailRemindersUpdatedAt: new Date()`. On invalid/expired token it returns HTTP `400` with `code: 'INVALID_UNSUBSCRIBE_TOKEN'`.
- **Authenticated profile toggle:** `PATCH /api/auth/profile` accepts boolean `emailRemindersEnabled` and updates `emailRemindersUpdatedAt` so users can opt out or re-enable reminders from their account settings.

### Secret & PII Redaction (`backend/utils/jobLogger.js`)

- `logJobEvent` emits single-line JSON with `scope: "cron"` and never throws.
- `redactForLog` recursively traverses objects up to depth 6 (max 50 array items, 50 object keys, 1,000 chars per string), safely handling circular references, `Buffer`, `Date`, `RegExp`, and `Error`.
- Object keys matching `/secret|password|token|apikey|api_key|authorization|cookie|uri|dsn/i` are replaced with `"[REDACTED]"`, except the boolean readiness flag `hasApiKey` (`true`/`false`), which is preserved for `healthCheck` observability (non-boolean values under `hasApiKey` and throwing getters on sensitive keys are still redacted).
- String redaction strips `xkeysib-*`, `xsmtpsib-*`, `sk-*`, `Bearer <token>`, `mongodb(+srv)://...` URIs, and email addresses (`[REDACTED_EMAIL]`), in addition to `redactSecretPatterns` and `redactSensitiveText`.
- `dailyReminder` never puts user names or email addresses into job summaries or `ReminderLog` failure reasons. `cronConfig.js` and `getCronStatus()` never expose secret values.

---

## 3. Every Implemented Job

Canonical registration order in `backend/jobs/index.js`: `dailyReminder`, `cleanup`, `statistics`, `healthCheck`, `maintenance`.

### 3.1 `dailyReminder`

- **Source:** `backend/jobs/dailyReminderJob.js`
- **Default schedule:** `0 9 * * *` (`CRON_DAILY_REMINDER_SCHEDULE`)
- **Purpose:** Sends a daily digest email to opted-in users who have unfinished mock interviews or resume analyses without an improved version inside the idle/age window.
- **Queries & collections touched:**
  - `Interview.aggregate`: matches `{ status: 'in-progress', updatedAt: { $gte: windowStart, $lte: windowEnd } }`, grouped by `$userId`.
  - `ResumeAnalysis.aggregate`: matches `{ improvedVersion: null, createdAt: { $gte: windowStart, $lte: windowEnd } }`, grouped by `$userId`.
  - `User.find`: matches `{ _id: { $in: candidateIds }, emailRemindersEnabled: { $ne: false } }` selecting `_id`, `name`, `email`, `emailRemindersEnabled`.
  - `ReminderLog`: reads existing rows for `{ userId, date, type: 'daily_digest' }`, claims a slot (`create` or retry `findOneAndUpdate`), and updates status to `sent`, `skipped`, or `failed`.
  - Window bounds: `windowStart = now - reminderMaxAgeDays`, `windowEnd = now - reminderMinIdleHours`.
- **Safety invariants:**
  - Skips early with `skipped: true` and `reason: 'email_not_configured'` when Brevo is unconfigured (non-dry-run), recording `JobExecutionLog.status = 'skipped'`.
  - When a non-dry-run batch has `failed > 0 && sent === 0`, returns `status: 'failed'` and `errorCode: 'email_delivery_failed'` so `cronService` records `JobExecutionLog.status = 'failed'`, increments `JobLock.failureCount`, and causes `scripts/runJob.js` to exit `1`.
  - Returns empty counts with warning `daily_reminder_empty_window` if `reminderMaxAgeDays` is shorter than `reminderMinIdleHours` (`windowStart > windowEnd`).
  - Validates recipient emails, escapes HTML, caps sends per run at `CRON_REMINDER_BATCH_SIZE` (remaining eligible users counted in `deferred`).
  - Uses the first origin from `FRONTEND_URL` for email links (`/dashboard`, `/profile`, `/interview`, `/resume-analyzer`) — enforcing `https://` when `NODE_ENV=production` — and `API_PUBLIC_URL` (fallback: `RENDER_EXTERNAL_URL`) for one-click unsubscribe links (also enforcing `https://` in production).
  - Logs no PII or secret strings.
- **Deduplication / idempotency:**
  - Unique compound index `{ userId: 1, date: 1, type: 1 }` on `ReminderLog` (where `date` is UTC `YYYY-MM-DD`, overridable via `options.date`).
  - Rows in `sent`, `pending`, or `skipped`, or `failed` with `attempts >= 3` (`MAX_SEND_ATTEMPTS = 3`), are treated as terminal and skipped (`alreadyProcessed`).
  - Failed rows with fewer than 3 attempts can be atomically re-claimed on a subsequent run.
- **Dry-run behavior:** Still queries eligible users and existing `ReminderLog` rows, and counts `wouldSend` (up to `batchSize`) and `deferred` without creating/updating `ReminderLog` or calling Brevo. Runs even when Brevo is unconfigured.
- **Summary fields:** `date`, `emailConfigured`, `eligibleUsers`, `wouldSend` *(dry-run only)*, `sent`, `skipped` *(number, or `true` on unconfigured early return)*, `failed`, `alreadyProcessed`, `deferred` *(included only when `> 0`)*, `status` / `errorCode` *(`'failed'` / `'email_delivery_failed'` only when `!dryRun && failed > 0 && sent === 0`)*, `reason` *(only when skipped unconfigured)*, `dryRun`.

### 3.2 `cleanup`

- **Source:** `backend/jobs/cleanupJob.js`
- **Default schedule:** `0 3 * * *` (`CRON_CLEANUP_SCHEDULE`)
- **Purpose:** Deletes expired non-running job locks, aged execution and reminder logs, and orphaned temporary files directly inside `backend/uploads/`.
- **Queries & collections touched:**
  - `JobLock`: `{ expiresAt: { $ne: null, $lt: now - 1h }, lastStatus: { $ne: 'running' } }` (`EXPIRED_LOCK_BUFFER_MS = 1 hour`).
  - `JobExecutionLog`: `{ startedAt: { $lt: now - logRetentionDays } }`.
  - `ReminderLog`: `{ createdAt: { $lt: now - reminderRetentionDays } }`.
  - Filesystem (`backend/uploads` or `options.uploadsDir`): inspects direct entries with `lstat`, `realpath`, and `mtimeMs < now - uploadMaxAgeHours`.
- **Safety invariants:**
  - Never deletes `User`, `ResumeAnalysis`, `Interview`, or `DailyStatistic` documents.
  - Never removes locks whose `lastStatus` is `'running'` or locks that expired less than 1 hour ago.
  - Filesystem cleanup skips dotfiles (e.g., `.gitkeep`), symlinks, directories, and any resolved path not strictly inside `uploadsDir` (path traversal protection); missing `uploads/` (`ENOENT`) is treated as zero files cleanly.
- **Deduplication / idempotency:** Re-running after a successful cleanup matches zero expired documents/files and returns zeros safely.
- **Dry-run behavior:** Uses `countDocuments` instead of `deleteMany` and skips `unlink` calls while returning the counts that would be deleted.
- **Summary fields:** `deletedJobLocks`, `deletedExecutionLogs`, `deletedReminderLogs`, `deletedTempFiles`, `skippedFiles`, `dryRun`.

### 3.3 `statistics`

- **Source:** `backend/jobs/statisticsJob.js`
- **Default schedule:** `15 0 * * *` (`CRON_STATISTICS_SCHEDULE`)
- **Purpose:** Computes daily platform analytics for a full UTC calendar day (by default, **yesterday UTC**) and stores a snapshot in `DailyStatistic`.
- **Queries & collections touched:**
  - `User`: `countDocuments` for total users, `createdAt` in `[dayStart, dayEnd)`, `emailRemindersEnabled: false`, and `{ aiUsageDate: date, aiUsageCount: { $gt: 0 } }`.
  - `ResumeAnalysis.aggregate` (`$facet`): total count, `avgAtsScore` (clamped `0–100`, rounded to 2 decimals), count with `improvedVersion` of BSON type `'object'`, sum of `coverLetters` array sizes, plus date-scoped `createdOnDate`, `aiPoweredOnDate`, and `fallbackOnDate`.
  - `Interview.aggregate` (`$facet`): total count, `inProgressTotal`, `avgCompletedScore` (clamped `0–100`, rounded to 2 decimals), `createdOnDate`, and `completedOnDate` (`status: 'completed'`, `updatedAt` in range).
  - `ReminderLog.aggregate`: matches `{ date }`, grouped by `$status` (`sent`, `skipped`, `failed`).
  - `DailyStatistic`: atomic `findOneAndUpdate({ date }, { $set: doc }, { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true })` (retries once on `11000`).
- **Safety invariants:** Read-only across user, resume, interview, and reminder collections. Validates `options.date` as a real UTC calendar date (`YYYY-MM-DD`). Stores `timezone: 'UTC'`, `computedAt`, and `durationMs` on the persisted document.
  - **Best-effort note:** `users.activeAiUsersOnDate` counts `{ aiUsageDate: date, aiUsageCount: { $gt: 0 } }`. Because `User.aiUsageDate` is overwritten on the next UTC day's first AI call, this field is a best-effort snapshot and may undercount users active between `00:00–00:15 UTC` (before the default `00:15` run) or when backfilling historical dates with `--date=YYYY-MM-DD`.
- **Deduplication / idempotency:** Unique index on `DailyStatistic.date`. Re-running for the same date atomically overwrites that day's snapshot without creating duplicates.
- **Dry-run behavior:** Executes all aggregations and returns the computed snapshot without writing to `DailyStatistic`.
- **Summary fields:** `date`, `timezone` (`'UTC'`), `users` (`total`, `newOnDate`, `optedOutOfReminders`, `activeAiUsersOnDate`), `resumes` (`total`, `createdOnDate`, `avgAtsScore`, `aiPoweredOnDate`, `fallbackOnDate`, `withImprovedVersion`, `totalCoverLetters`), `interviews` (`total`, `createdOnDate`, `completedOnDate`, `inProgressTotal`, `avgCompletedScore`), `reminders` (`sentOnDate`, `skippedOnDate`, `failedOnDate`), `dryRun`.

### 3.4 `healthCheck`

- **Source:** `backend/jobs/healthCheckJob.js`
- **Default schedule:** `*/15 * * * *` (`CRON_HEALTH_CHECK_SCHEDULE`)
- **Purpose:** Periodically checks MongoDB connectivity and ping latency, Node heap pressure, non-secret service configuration flags, stale leases, and recent job failures.
- **Queries & collections touched:**
  - `mongoose.connection.db.admin().command({ ping: 1 })` with a 5,000 ms timeout (`PING_TIMEOUT_MS`).
  - When connected and ping succeeds, runs count-only diagnostics:
    - `ResumeAnalysis.countDocuments({ improvingAt: { $ne: null, $lt: staleCutoff } })`
    - `Interview.countDocuments({ questions: { $elemMatch: { evaluatingAt: { $ne: null, $lt: staleCutoff } } } })`
    - `JobLock.countDocuments({ lastStatus: 'running', expiresAt: { $ne: null, $lt: now } })`
    - `JobExecutionLog.countDocuments({ status: 'failed', startedAt: { $gte: now - 24h } })`
- **Safety invariants:**
  - Never throws on DB outage or diagnostic query failure; reports `status: 'degraded'` with explicit `issues` codes (`db_disconnected`, `db_ping_failed`, `high_heap_usage`, `diagnostics_query_failed`, `stale_leases_detected`, `recent_job_failures`).
  - Parses `--max-old-space-size` from `NODE_OPTIONS` and `process.execArgv` (CLI flags take precedence) and falls back to `v8.getHeapStatistics().heap_size_limit`. Flags `high_heap_usage` at `>= 85%`.
  - Reports boolean service flags only (never API keys or tokens).
  - Runs even when MongoDB is disconnected or lock acquisition throws.
- **Deduplication / idempotency:** Completely read-only against application collections; updates in-memory `lastHealth` inside `cronService` after each run.
- **Dry-run behavior:** Job is already read-only and produces the same diagnostic summary under `--dry-run`.
- **Summary fields:** `status` (`'ok' | 'degraded'`), `issues` (`string[]`), `db` (`state`, `readyState`, `connected`, `pingOk`, `pingMs`), `uptimeSeconds`, `memory` (`rssMb`, `heapUsedMb`, `heapTotalMb`, `externalMb`, `heapLimitMb`, `heapUsedPct`), `services` (`openaiConfigured`, `email: { provider, configured, hasApiKey, hasValidSenderEmail }`, `unsubscribeConfigured`, `cronEnabled`), `diagnostics` (`staleResumeLeases`, `staleInterviewLeases`, `expiredRunningLocks`, `recentFailedJobs24h`), `checkedAt`.

### 3.5 `maintenance`

- **Source:** `backend/jobs/maintenanceJob.js`
- **Default schedule:** `30 2 * * *` (`CRON_MAINTENANCE_SCHEDULE`)
- **Purpose:** Performs non-destructive operational healing to clear orphaned AI processing leases, reset expired account lockouts, recover stuck job locks, and verify yesterday's UTC `DailyStatistic` record exists.
- **Queries & collections touched:**
  - `ResumeAnalysis.updateMany`: unsets `improvingAt` where `improvingAt != null && improvingAt < staleCutoff`.
  - `Interview.updateMany`: uses `arrayFilters` to unset `questions.$[q].evaluatingAt` where `evaluatingAt != null && evaluatingAt < staleCutoff`.
  - `User.updateMany`: unsets `lockUntil` and sets `failedLoginAttempts: 0` where `lockUntil != null && lockUntil <= now`.
  - `JobLock.updateMany`: where `jobName != 'maintenance'`, `lastStatus === 'running'`, and `expiresAt != null && expiresAt < now`, sets `lastStatus: 'failed'`, `lastError: 'lease_expired_recovered'`, `ownerId: null`, `lockedAt: null`, `expiresAt: null`.
  - `DailyStatistic.exists({ date: previousUtcDateKey })`.
- **Safety invariants:**
  - Never deletes users, resumes, interviews, or statistics.
  - Excludes its own lock (`jobName: { $ne: 'maintenance' }`) so it cannot clobber its active execution lease.
  - Emits warning `maintenance_previous_stats_missing` when `previousDayStatsPresent` is `false`.
- **Deduplication / idempotency:** Re-running immediately after healing matches zero stale documents and performs no further mutations.
- **Dry-run behavior:** Uses `countDocuments` instead of `updateMany` while still checking `DailyStatistic.exists`, without mutating any documents.
- **Summary fields:** `clearedResumeLeases`, `clearedInterviewLeases`, `clearedExpiredLockouts`, `recoveredExpiredLocks`, `previousDayStatsPresent`, `dryRun`.

---

## 4. Execution Schedules

All cron expressions are validated by `node-cron.validate()` (`node-cron` v4 accepts standard 5-field expressions as well as 6-field expressions and aliases such as `@daily`) and evaluated in `CRON_TIMEZONE` (default: `UTC`).

| Job Name | Env Override | Default Cron | Timezone | Timing (Default UTC) | Rationale / Ordering |
| --- | --- | --- | --- | --- | --- |
| `statistics` | `CRON_STATISTICS_SCHEDULE` | `15 0 * * *` | `UTC` | Daily at 00:15 UTC | Runs 15 minutes after UTC midnight so yesterday's UTC window is fully closed before snapshotting. |
| `maintenance` | `CRON_MAINTENANCE_SCHEDULE` | `30 2 * * *` | `UTC` | Daily at 02:30 UTC | Off-peak healing of stale AI leases, expired lockouts, and stuck job locks; verifies the `00:15` stats snapshot ran. |
| `cleanup` | `CRON_CLEANUP_SCHEDULE` | `0 3 * * *` | `UTC` | Daily at 03:00 UTC | Runs 30 minutes after `maintenance` so recovered expired locks are no longer `running` and can be pruned cleanly alongside aged logs and temp files. |
| `dailyReminder` | `CRON_DAILY_REMINDER_SCHEDULE` | `0 9 * * *` | `UTC` | Daily at 09:00 UTC | Morning digest email for opted-in users with 24h–14d idle unfinished interviews or resumes. |
| `healthCheck` | `CRON_HEALTH_CHECK_SCHEDULE` | `*/15 * * * *` | `UTC` | Every 15 minutes | Continuous heartbeat monitoring MongoDB ping, heap usage, stale leases, and 24h job failures. |

> **Timezone note:** Changing `CRON_TIMEZONE` shifts when schedules fire on the clock, but `statistics` date snapshots, `maintenance`'s `previousUtcDateKey` check, and `dailyReminder`'s deduplication `date` key are always computed in **UTC** (`YYYY-MM-DD`).

---

## 5. Required & Optional Environment Variables

### Cron Scheduler & Tuning Variables (`backend/utils/cronConfig.js`)

All numeric variables must contain digits only (`^\d+$` — no decimals, signs, or units). Any invalid value logs `cron_invalid_config` and prevents the scheduler from starting without crashing the HTTP server.

| Variable | Required? | Default | Allowed Values / Bounds | Purpose | Secret? |
| --- | --- | --- | --- | --- | --- |
| `ENABLE_CRON_JOBS` | Optional | `true` (`false` when `NODE_ENV=test`) | `true`, `false`, `1`, `0`, `yes`, `no` | Master toggle for the in-process cron scheduler (`render.yaml` sets `"true"`). | No |
| `CRON_TIMEZONE` | Optional | `UTC` | Valid IANA timezone (1–100 chars, e.g., `UTC`, `Asia/Kolkata`, `America/New_York`) | Timezone used to evaluate cron trigger expressions. | No |
| `CRON_DRY_RUN` | Optional | `false` | `true`, `false`, `1`, `0`, `yes`, `no` | Global dry-run mode (no emails sent, no records/files deleted, no leases/stats mutated). | No |
| `CRON_INSTANCE_ID` | Optional | `<RENDER_INSTANCE_ID \| hostname>-<pid>-<8-char-uuid>` | Single-line string (whitespace replaced with `-`, max 120 chars) | Custom distributed lock owner prefix for multi-instance deployments. | No |
| `CRON_DAILY_REMINDER_SCHEDULE` | Optional | `0 9 * * *` | Valid `node-cron` v4 expression (5-field, 6-field, or alias; max 120 chars) | Schedule override for `dailyReminder`. | No |
| `CRON_CLEANUP_SCHEDULE` | Optional | `0 3 * * *` | Valid `node-cron` v4 expression (5-field, 6-field, or alias; max 120 chars) | Schedule override for `cleanup`. | No |
| `CRON_STATISTICS_SCHEDULE` | Optional | `15 0 * * *` | Valid `node-cron` v4 expression (5-field, 6-field, or alias; max 120 chars) | Schedule override for `statistics`. | No |
| `CRON_HEALTH_CHECK_SCHEDULE` | Optional | `*/15 * * * *` | Valid `node-cron` v4 expression (5-field, 6-field, or alias; max 120 chars) | Schedule override for `healthCheck`. | No |
| `CRON_MAINTENANCE_SCHEDULE` | Optional | `30 2 * * *` | Valid `node-cron` v4 expression (5-field, 6-field, or alias; max 120 chars) | Schedule override for `maintenance`. | No |
| `CRON_LOCK_TTL_MS` | Optional | `600000` (10 min) | Integer `30000`–`3600000` | `JobLock` lease TTL in milliseconds. Renewal runs every `max(10000, floor(TTL / 3))`. | No |
| `CRON_LOG_RETENTION_DAYS` | Optional | `30` | Integer `1`–`365` | Age threshold for `cleanup` deleting `JobExecutionLog` rows. | No |
| `CRON_REMINDER_RETENTION_DAYS` | Optional | `90` | Integer `7`–`365` | Age threshold for `cleanup` deleting `ReminderLog` rows. | No |
| `CRON_REMINDER_MIN_IDLE_HOURS` | Optional | `24` | Integer `1`–`168` | Minimum idle age (hours) before unfinished work qualifies for `dailyReminder`. | No |
| `CRON_REMINDER_MAX_AGE_DAYS` | Optional | `14` | Integer `1`–`90` | Maximum lookback age (days) for unfinished work in `dailyReminder`. Should satisfy `maxAgeDays * 24 >= minIdleHours`. | No |
| `CRON_REMINDER_BATCH_SIZE` | Optional | `50` | Integer `1`–`500` | Maximum reminder send attempts per `dailyReminder` run. | No |
| `CRON_STALE_LEASE_MINUTES` | Optional | `10` | Integer `2`–`120` | Age threshold for `healthCheck` and `maintenance` stale AI lease detection/clearing. | No |
| `CRON_UPLOAD_MAX_AGE_HOURS` | Optional | `24` | Integer `1`–`168` | Minimum file age (hours) before `cleanup` removes orphaned files from `backend/uploads/`. | No |

### Email, Unsubscribe & Link Variables

| Variable | Required? | Default | Allowed Values / Bounds | Purpose | Secret? |
| --- | --- | --- | --- | --- | --- |
| `BREVO_API_KEY` | Optional | Empty | Brevo REST v3 API key | Authenticates `POST https://api.brevo.com/v3/smtp/email`. When empty, `dailyReminder` skips safely. | **Yes** |
| `BREVO_SENDER_EMAIL` | Optional | Empty | Valid email address verified in Brevo | Sender address for reminder emails. Both `BREVO_API_KEY` and valid `BREVO_SENDER_EMAIL` must be set to send. | No |
| `BREVO_SENDER_NAME` | Optional | `AI CareerForge` | Single-line string (max 100 chars) | Display name shown in the `From` header. | No |
| `API_PUBLIC_URL` | Optional | Empty (falls back to `RENDER_EXTERNAL_URL` in `dailyReminder`) | Pure URL (`https://`-only when `NODE_ENV=production`; no credentials, query, or hash; no trailing slash) | Base URL used to build RFC 8058 `List-Unsubscribe` links (`/api/auth/unsubscribe?token=...`). | No |
| `UNSUBSCRIBE_SECRET` | Optional | Empty (falls back to `JWT_SECRET` for HMAC derivation) | Strong random secret string | Dedicated HMAC signing secret override so unsubscribe tokens can be rotated independently of JWTs. | **Yes** |
| `FRONTEND_URL` | Required in production | `http://localhost:3000,http://localhost:5173` (non-prod only) | Comma-separated pure origins (`https://`-only in production, no trailing slash) | CORS allowlist; `dailyReminder` uses the **first** entry to build CTA links (`/dashboard`, `/profile`, `/interview`, `/resume-analyzer`). | No |

### Related Runtime Variables Read by Cron

The cron subsystem also reads these existing backend/platform variables: `NODE_ENV` (controls `ENABLE_CRON_JOBS` default and TLS/origin rules), `MONGODB_URI` (required database connection), `JWT_SECRET` (required; fallback HMAC base key for unsubscribe tokens), `OPENAI_API_KEY` (checked for presence in `healthCheck`), `NODE_OPTIONS` (parsed for `--max-old-space-size` by `healthCheck`), and Render-injected `RENDER_INSTANCE_ID` / `RENDER_EXTERNAL_URL`.

---

## 6. How to Test Jobs Locally

All commands below assume Node.js `>=20.0.0` and run from `backend/` with `backend/.env` configured (copy from `backend/.env.example`).

### 6.1 Run the Automated Test Suite

```bash
cd backend
npm test
```

Runs `node --test --test-concurrency=1 tests/unit/*.test.js tests/integration/*.test.js`. Note that `NODE_ENV=test` defaults `ENABLE_CRON_JOBS` to `false`.

### 6.2 List Registered Jobs (No Database Required)

```bash
npm run cron:run -- list
```

Prints JSON listing the active `timezone`, all 5 job names, each job's `defaultSchedule`, and `configuredSchedule` (when overridden by env vars).

### 6.3 Run Individual Jobs or `all` via `backend/scripts/runJob.js`

CLI usage:

```text
node scripts/runJob.js <jobName|all|list> [--date=YYYY-MM-DD] [--dry-run]
```

Common invocations:

```bash
# Dry-run individual jobs (safe: no emails sent, no records/files deleted, no stats/leases mutated)
npm run cron:run -- dailyReminder --dry-run
npm run cron:run -- cleanup --dry-run
npm run cron:run -- statistics --dry-run
npm run cron:run -- healthCheck --dry-run
npm run cron:run -- maintenance --dry-run

# Target a specific UTC calendar date (used by statistics and dailyReminder; ignored by others)
npm run cron:run -- statistics --date=2026-01-15 --dry-run
npm run cron:run -- dailyReminder --date=2026-01-15 --dry-run

# Dry-run all 5 jobs sequentially in canonical order
npm run cron:run -- all --dry-run

# Execute a live job locally
npm run cron:run -- statistics --date=2026-01-15
npm run cron:run -- all
```

- **Exit code:** `0` when all selected jobs succeed or skip, and `1` on invalid arguments, DB connection errors, or any job with `status: "failed"` (including `dailyReminder` returning `status: "failed"` / `errorCode: "email_delivery_failed"` when `failed > 0 && sent === 0`).
- **Important:** `runJob.js` still connects to MongoDB, acquires `JobLock`, and writes a `JobExecutionLog` entry even when `--dry-run` is passed. `--dry-run` prevents job-level side effects (emails, deletions, lease/lockout updates, `DailyStatistic` upserts).

### 6.4 Disable Cron During Local API Development

**Bash / macOS / Linux:**

```bash
ENABLE_CRON_JOBS=false npm run dev
```

**Windows PowerShell:**

```powershell
$env:ENABLE_CRON_JOBS="false"; npm run dev
```

Or set `ENABLE_CRON_JOBS=false` in your local `backend/.env`.

### 6.5 Test Brevo Safely

1. **Unconfigured skip test (default local state):** Leave `BREVO_API_KEY` and/or `BREVO_SENDER_EMAIL` unset or empty.
   - Live run (`npm run cron:run -- dailyReminder`): returns `emailConfigured: false`, `skipped: true`, `reason: "email_not_configured"`, `sent: 0`, records `JobExecutionLog.status = "skipped"`, and emits `daily_reminder_skipped_unconfigured` — no fake emails are logged as sent.
   - Dry run (`npm run cron:run -- dailyReminder --dry-run`): still computes `eligibleUsers` and `wouldSend` so you can verify query logic without credentials.
2. **Real Brevo test sender:**
   - Verify a sender email in Brevo and set `BREVO_API_KEY=<your-brevo-api-key>`, `BREVO_SENDER_EMAIL=noreply@your-verified-domain.example`, and `API_PUBLIC_URL=http://localhost:5000` (or your staging tunnel/Render URL) in `backend/.env`.
   - Start with `CRON_REMINDER_BATCH_SIZE=1` and run `--dry-run` first to verify `eligibleUsers` and `wouldSend`.
   - Test live delivery only against a disposable test user account whose `emailRemindersEnabled` is `true` and verify the received `List-Unsubscribe` header. Never commit real keys.

---

## 7. How to Deploy on Render

### 7.1 Service Configuration (`render.yaml`)

The repository's Render Blueprint defines:

| Setting | Value |
| --- | --- |
| Service name | `ai-careerforge-api` |
| Runtime | `node` |
| Plan | `free` |
| Root Directory | `backend` |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Auto-Deploy | `true` (gate on **After CI Checks Pass** in Render dashboard) |
| Existing live URL | `https://ai-resume-analyser-rugb.onrender.com` |

`render.yaml` pre-populates `NODE_ENV=production`, `TRUST_PROXY="1"`, `NODE_OPTIONS=--max-old-space-size=384`, `OPENAI_MODEL=gpt-4o-mini`, `ENABLE_CRON_JOBS="true"`, `CRON_TIMEZONE="UTC"`, and auto-generates `JWT_SECRET`. Variables marked `sync: false` (`MONGODB_URI`, `OPENAI_API_KEY`, `FRONTEND_URL`) must be entered in the Render dashboard.

### 7.2 Step-by-Step Deployment

1. **Sync Blueprint or confirm service settings:** Connect the GitHub repository in Render via **New → Blueprint** (reads `render.yaml`), or open the existing `ai-careerforge-api` web service.
2. **Configure required secrets (`Environment` tab):**
   - `MONGODB_URI`: MongoDB Atlas `mongodb+srv://...` connection string (TLS required in production).
   - `FRONTEND_URL`: Exact `https://` frontend origin(s), comma-separated, no trailing slash (e.g., `https://ai-resume-analyser-silk-theta.vercel.app`).
   - `OPENAI_API_KEY`: Optional (algorithmic fallback if omitted).
3. **Configure optional cron & email variables (`Environment` tab):**
   - Confirm `ENABLE_CRON_JOBS=true`, `CRON_TIMEZONE=UTC`, and `NODE_OPTIONS=--max-old-space-size=384`.
   - To enable reminder emails, add `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (verified in Brevo), `BREVO_SENDER_NAME` (optional, default `AI CareerForge`), `API_PUBLIC_URL=https://ai-resume-analyser-rugb.onrender.com` (explicitly recommended even though `RENDER_EXTERNAL_URL` is used as a fallback), and optionally `UNSUBSCRIBE_SECRET` (generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
   - Add any schedule or tuning overrides from Section 5 if needed.
4. **Save & deploy:** Trigger a manual deploy (or push to the connected branch). Wait for `/api/health` to return `200`.
5. **Verify startup logs (`Logs` tab):** Look for:
   - `MongoDB Connected: <host>/<db>`
   - `AI CareerForge API listening on port ... (production)`
   - Structured JSON line containing `"scope":"cron","job":"scheduler","event":"cron_started"` with `"jobCount":5` and all 5 scheduled job entries.
   - Wait for the first `healthCheck` tick (within 15 minutes) and confirm `"event":"health_check_ok"` (or inspect `issues` if `"health_check_degraded"`).

### 7.3 Render Limitations & Upgrade Paths

Be aware of these real operational constraints on the current `plan: free` setup:

- **Free-tier sleep / spin-down:** Render `free` web services spin down after inactivity (no inbound HTTP requests for ~15 minutes). When the container is asleep, the Node process is stopped, so **in-process `node-cron` jobs do NOT fire** (`00:15`, `02:30`, `03:00`, `09:00`, or `*/15`), and missed runs are **not** automatically replayed on wake-up.
- **Single-instance vs multi-instance:** On a single instance, `noOverlap: true` and the in-process `runningJobs` map prevent overlap. Scaling to multiple instances is safe because MongoDB `JobLock` ensures only one instance executes each job per tick (other instances log `lock_held` and skip cleanly).
- **`384 MB` heap limit:** `render.yaml` sets `NODE_OPTIONS=--max-old-space-size=384` to fit within free-tier memory. `healthCheck` flags `high_heap_usage` at `>= 85%` (~326.4 MB used). Keep `CRON_REMINDER_BATCH_SIZE` modest (default `50`).
- **How to guarantee on-time execution:**
  1. **Upgrade the web service plan** (e.g., Render Starter or higher, always-on) so the in-process scheduler never sleeps.
  2. **Use Render Cron Job services (alternative without upgrading the web dyno):** Create separate Render Cron Jobs pointing to `backend/` running `node scripts/runJob.js statistics`, `node scripts/runJob.js maintenance`, `node scripts/runJob.js cleanup`, and `node scripts/runJob.js dailyReminder` on their respective UTC schedules, sharing the same MongoDB/Brevo env vars. Set `ENABLE_CRON_JOBS=false` on the web service if you offload all schedules (leaving `JobLock` safe either way).

---

## 8. How to Monitor Job Execution

### 8.1 Render Structured JSON Logs

Every cron event emitted by `logJobEvent` is a single-line JSON object containing `timestamp`, `level` (`info` | `warn` | `error`), `scope` (`"cron"`), `job`, `runId`, `instanceId`, `event`, `message`, plus optional `durationMs`, `status`, and redacted `meta`.

Useful filter queries in the Render **Logs** tab:

| Goal | Filter Text |
| --- | --- |
| All cron logs | `"scope":"cron"` |
| Scheduler lifecycle | `"job":"scheduler"` or `"event":"cron_started"` |
| Errors only | `"scope":"cron","level":"error"` |
| Specific job | `"scope":"cron","job":"dailyReminder"` |
| Skipped runs | `"event":"job_skipped"` |
| Degraded health checks | `"event":"health_check_degraded"` |
| Missing daily stats warning | `"event":"maintenance_previous_stats_missing"` |

### 8.2 MongoDB Atlas / `mongosh` Queries

Run these in MongoDB Atlas Data Explorer or `mongosh`:

```javascript
// 1. Latest 20 job executions
db.jobexecutionlogs
  .find({}, { jobName: 1, status: 1, skipReason: 1, trigger: 1, durationMs: 1, errorCode: 1, errorMessage: 1, startedAt: 1 })
  .sort({ startedAt: -1 })
  .limit(20);

// 2. Failures in the last 24 hours
db.jobexecutionlogs
  .find({ status: "failed", startedAt: { $gte: new Date(Date.now() - 86400000) } })
  .sort({ startedAt: -1 });

// 3. Current distributed lock state & failure counts
db.joblocks.find(
  {},
  { jobName: 1, ownerId: 1, lastStatus: 1, expiresAt: 1, lastDurationMs: 1, runCount: 1, failureCount: 1, lastError: 1 }
);

// 4. Daily reminder breakdown for a UTC date
db.reminderlogs.aggregate([
  { $match: { date: "2026-01-15" } },
  { $group: { _id: { status: "$status", reason: "$reason" }, count: { $sum: 1 } } }
]);

// 5. Most recent DailyStatistic snapshots
db.dailystatistics.find().sort({ date: -1 }).limit(7);
```

### 8.3 Programmatic Status (`getCronStatus()`)

`require('./services/cronService').getCronStatus()` returns a non-secret, in-memory snapshot for the current Node process:

- `started`, `enabled`, `timezone`, `instanceId`, `dryRun`
- `runningJobs` (array of active job names)
- `jobs[]` (per job: `name`, `schedule`, `description`, `status`, `nextRun`, `lastRun`)
- `lastHealth` (most recent `healthCheck` outcome)
- `configErrors` (present only if configuration validation failed)

### 8.4 Why `/api/health` Stays Minimal

`GET /api/health` intentionally returns only `{ status: "ok" | "degraded", timestamp }` (HTTP `200` when MongoDB is connected, `503` otherwise) and is exempt from rate limiting. Detailed heap metrics, stale-lease counts, Brevo/OpenAI flags, and recent job failure counts are deliberately kept out of `/api/health` so public probes never leak internal operational state.

---

## 9. How to Troubleshoot Failures

| Symptom / Code | Likely Cause | Fix / Next Step |
| --- | --- | --- |
| `cron_disabled` | `ENABLE_CRON_JOBS` is `false`/`0`/`no`, or `NODE_ENV=test` with no override. | Set `ENABLE_CRON_JOBS=true` in Render (or `.env`) and restart. |
| `cron_invalid_config` / `INVALID_CONFIG` | Bad cron expression, invalid IANA `CRON_TIMEZONE`, non-boolean toggle, or out-of-range/non-digit integer env var. | Inspect `meta.errors` in the log line (or `configErrors` in `getCronStatus()`), fix values against Section 5 bounds, and redeploy. |
| `lock_held` / stuck lock (`expiredRunningLocks > 0`) | Another instance is actively running the job, or a process crashed mid-run before releasing its lock. | Wait for `CRON_LOCK_TTL_MS` (default 10 min) or let `maintenance` recover expired running locks. To clear a confirmed-dead lock immediately, run `npm run cron:run -- maintenance` (or check `db.joblocks` and clear `ownerId`/`expiresAt` only after verifying no instance is running). |
| `LOCK_ACQUIRE_ERROR` / `job_lock_lost` | Transient MongoDB error during lock acquire, or a job ran longer than `CRON_LOCK_TTL_MS` while renewals failed. | Check MongoDB Atlas connectivity/latency; if a job legitimately takes longer, inspect slow queries or increase `CRON_LOCK_TTL_MS`. |
| `db_disconnected` / `db_ping_failed` | MongoDB Atlas URI invalid, IP access list blocking Render, cluster paused, or TLS missing in production. | Confirm `MONGODB_URI` uses `mongodb+srv://` (or `tls=true`), verify Atlas Network Access, and check `/api/health` (returns `503`). |
| `email_not_configured` | `BREVO_API_KEY` is missing or `BREVO_SENDER_EMAIL` is missing/invalid. | Set both in Render Environment tab; verify the sender address in Brevo. |
| Brevo `provider_error_401` / `provider_error_403` | Invalid/revoked `BREVO_API_KEY`, IP restriction in Brevo, or unverified `BREVO_SENDER_EMAIL`/domain. | Rotate API key, authorize outbound requests or remove IP blocks in Brevo, and verify sender domain authentication (SPF/DKIM). Non-retryable until fixed. |
| Brevo `provider_error_429` / `provider_error_5xx` / `timeout` / `network_error` | Brevo rate limit, provider outage, or network timeout (>10s). | Marked `retryable: true`; `dailyReminder` retries failed users up to `3` attempts total per UTC date (`ReminderLog.attempts < 3`). Lower `CRON_REMINDER_BATCH_SIZE` if hitting rate limits. |
| `INVALID_UNSUBSCRIBE_TOKEN` | Token expired (>30 days default), malformed/truncated, `UNSUBSCRIBE_SECRET` or `JWT_SECRET` was rotated after email send, or `API_PUBLIC_URL` was wrong. | Users can always toggle reminders via `PATCH /api/auth/profile` (`{ emailRemindersEnabled: false }`) in account settings. Ensure `API_PUBLIC_URL` has no query/hash/credentials/trailing slash. |
| `AUTH_RATE_LIMITED` on `/api/auth/unsubscribe` | Client exceeded `authLimiter` (20 requests / 15 min per IP). | Wait for the 15-minute window to reset before retrying. |
| `high_heap_usage` | `heapUsedMb / heapLimitMb >= 85%` (approx. `>= 326.4 MB` under `--max-old-space-size=384`). | Check Render memory graphs, review recent large PDF/AI requests, keep `CRON_REMINDER_BATCH_SIZE` modest, or upgrade Render memory tier. |
| `stale_leases_detected` | Crashed/timed-out AI requests left `ResumeAnalysis.improvingAt` or `Interview.questions[].evaluatingAt` set, or a `JobLock` expired while `running`. | Run `npm run cron:run -- maintenance --dry-run` to inspect counts, then `npm run cron:run -- maintenance` to clear stale leases safely. |
| `recent_job_failures` | One or more `JobExecutionLog` documents have `status: "failed"` in the last 24 hours. | Query `db.jobexecutionlogs` (Section 8.2) for `errorCode` and `errorMessage`, fix the root cause, and confirm the next run succeeds. |
| `daily_reminder_empty_window` | `CRON_REMINDER_MAX_AGE_DAYS * 24 < CRON_REMINDER_MIN_IDLE_HOURS`. | Increase `CRON_REMINDER_MAX_AGE_DAYS` or lower `CRON_REMINDER_MIN_IDLE_HOURS`. |
| Missed runs on Render `free` tier | Container spun down due to HTTP inactivity before the cron time arrived. | Check `db.jobexecutionlogs` for gaps; upgrade to an always-on Render plan or move schedules to Render Cron Job services (Section 7.3). |
| `previousDayStatsPresent: false` (`maintenance_previous_stats_missing`) | `statistics` did not run for yesterday UTC (e.g., free-tier sleep, DB outage, or scheduler disabled). | Backfill immediately with `npm run cron:run -- statistics --date=YYYY-MM-DD` (idempotent upsert). |
