const JOB_NAMES = Object.freeze([
  'dailyReminder',
  'cleanup',
  'statistics',
  'healthCheck',
  'maintenance',
]);

const JOB_LOADERS = Object.freeze({
  dailyReminder: () => require('./dailyReminderJob'),
  cleanup: () => require('./cleanupJob'),
  statistics: () => require('./statisticsJob'),
  healthCheck: () => require('./healthCheckJob'),
  maintenance: () => require('./maintenanceJob'),
});

/**
 * Lazily load and return all registered cron job modules in canonical order.
 */
function getJobs() {
  return JOB_NAMES.map((name) => JOB_LOADERS[name]());
}

/**
 * Lazily load and return a single cron job module by name, or null if unknown.
 */
function getJobByName(name) {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(JOB_LOADERS, name)) {
    return null;
  }
  return JOB_LOADERS[name]();
}

module.exports = {
  JOB_NAMES,
  getJobs,
  getJobByName,
};
