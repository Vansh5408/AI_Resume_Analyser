const mongoose = require('mongoose');

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const dailyStatisticSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: [true, 'Statistic date is required'],
      unique: true,
      match: [DATE_KEY_REGEX, 'Date must be formatted as YYYY-MM-DD'],
    },
    timezone: {
      type: String,
      default: 'UTC',
      trim: true,
      maxlength: 64,
    },
    users: {
      total: { type: Number, default: 0, min: 0 },
      newOnDate: { type: Number, default: 0, min: 0 },
      optedOutOfReminders: { type: Number, default: 0, min: 0 },
      activeAiUsersOnDate: { type: Number, default: 0, min: 0 },
    },
    resumes: {
      total: { type: Number, default: 0, min: 0 },
      createdOnDate: { type: Number, default: 0, min: 0 },
      avgAtsScore: { type: Number, default: 0, min: 0, max: 100 },
      aiPoweredOnDate: { type: Number, default: 0, min: 0 },
      fallbackOnDate: { type: Number, default: 0, min: 0 },
      withImprovedVersion: { type: Number, default: 0, min: 0 },
      totalCoverLetters: { type: Number, default: 0, min: 0 },
    },
    interviews: {
      total: { type: Number, default: 0, min: 0 },
      createdOnDate: { type: Number, default: 0, min: 0 },
      completedOnDate: { type: Number, default: 0, min: 0 },
      inProgressTotal: { type: Number, default: 0, min: 0 },
      avgCompletedScore: { type: Number, default: 0, min: 0, max: 100 },
    },
    reminders: {
      sentOnDate: { type: Number, default: 0, min: 0 },
      skippedOnDate: { type: Number, default: 0, min: 0 },
      failedOnDate: { type: Number, default: 0, min: 0 },
    },
    computedAt: {
      type: Date,
      default: Date.now,
    },
    durationMs: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('DailyStatistic', dailyStatisticSchema);
