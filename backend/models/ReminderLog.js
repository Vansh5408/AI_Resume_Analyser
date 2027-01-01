const mongoose = require('mongoose');

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const reminderLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: String,
      required: true,
      match: [DATE_KEY_REGEX, 'Date must be formatted as YYYY-MM-DD'],
    },
    type: {
      type: String,
      enum: ['daily_digest'],
      default: 'daily_digest',
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'skipped', 'failed'],
      required: true,
    },
    reason: {
      type: String,
      default: '',
      maxlength: 200,
    },
    activities: {
      unfinishedInterviews: { type: Number, default: 0, min: 0 },
      resumesWithoutImprovement: { type: Number, default: 0, min: 0 },
    },
    providerMessageId: {
      type: String,
      default: null,
      maxlength: 255,
    },
    attempts: {
      type: Number,
      default: 1,
      min: 0,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

reminderLogSchema.index({ userId: 1, date: 1, type: 1 }, { unique: true });
reminderLogSchema.index({ date: 1, status: 1 });
reminderLogSchema.index({ createdAt: 1 });

module.exports = mongoose.model('ReminderLog', reminderLogSchema);
