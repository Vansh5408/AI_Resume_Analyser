const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, EXPERIENCE_LEVELS } = require('../utils/constants');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [50, 'Name must be at most 50 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email is too long'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please enter a valid email'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      // Schema keeps 6 so legacy accounts remain updatable; controllers enforce >= 8 for new passwords
      minlength: 6,
      maxlength: 128,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    avatar: {
      type: String,
      default: '',
      maxlength: 500,
      validate: {
        validator: (v) => v === '' || /^https:\/\//i.test(v),
        message: 'Avatar URL must use https://',
      },
    },
    targetRole: {
      type: String,
      enum: ['', ...ROLES],
      default: '',
    },
    experienceLevel: {
      type: String,
      enum: ['', ...EXPERIENCE_LEVELS],
      default: '',
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
    lockUntil: {
      type: Date,
      default: null,
      select: false,
    },
    aiUsageDate: {
      type: String,
      default: '',
      maxlength: 10,
      select: false,
    },
    aiUsageCount: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
    emailRemindersEnabled: {
      type: Boolean,
      default: true,
    },
    emailRemindersUpdatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.tokenVersion;
        delete ret.failedLoginAttempts;
        delete ret.lockUntil;
        delete ret.aiUsageDate;
        delete ret.aiUsageCount;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.tokenVersion;
        delete ret.failedLoginAttempts;
        delete ret.lockUntil;
        delete ret.aiUsageDate;
        delete ret.aiUsageCount;
        return ret;
      },
    },
  }
);

// Async pre-save hook (Mongoose 8 style — no `next` callback)
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  if (!this.password || typeof candidatePassword !== 'string') return false;
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
