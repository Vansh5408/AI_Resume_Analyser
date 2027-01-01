const mongoose = require('mongoose');

const jobLockSchema = new mongoose.Schema(
  {
    jobName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 100,
    },
    ownerId: {
      type: String,
      default: null,
      maxlength: 160,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    lastStartedAt: {
      type: Date,
      default: null,
    },
    lastFinishedAt: {
      type: Date,
      default: null,
    },
    lastDurationMs: {
      type: Number,
      default: null,
      min: 0,
    },
    lastStatus: {
      type: String,
      enum: ['idle', 'running', 'succeeded', 'failed', 'skipped'],
      default: 'idle',
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 500,
    },
    runCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    failureCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

jobLockSchema.index({ expiresAt: 1 });

module.exports = mongoose.model('JobLock', jobLockSchema);
