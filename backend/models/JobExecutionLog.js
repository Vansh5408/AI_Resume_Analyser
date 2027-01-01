const mongoose = require('mongoose');

const jobExecutionLogSchema = new mongoose.Schema(
  {
    jobName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    runId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 120,
    },
    instanceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    trigger: {
      type: String,
      enum: ['schedule', 'manual'],
      default: 'schedule',
    },
    status: {
      type: String,
      enum: ['succeeded', 'failed', 'skipped'],
      required: true,
    },
    skipReason: {
      type: String,
      default: null,
      maxlength: 200,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    finishedAt: {
      type: Date,
      required: true,
    },
    durationMs: {
      type: Number,
      required: true,
      min: 0,
    },
    summary: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    errorCode: {
      type: String,
      default: null,
      maxlength: 100,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

jobExecutionLogSchema.index({ jobName: 1, startedAt: -1 });
jobExecutionLogSchema.index({ startedAt: 1 });

module.exports = mongoose.model('JobExecutionLog', jobExecutionLogSchema);
