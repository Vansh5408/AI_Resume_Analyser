const mongoose = require('mongoose');
const { ROLES, EXPERIENCE_LEVELS, INTERVIEW_FOCUS } = require('../utils/constants');

const questionSchema = new mongoose.Schema({
  question: { type: String, required: true, maxlength: 2000 },
  type: {
    type: String,
    enum: ['technical', 'hr', 'behavioral', 'situational'],
    default: 'technical',
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium',
  },
  expectedTopics: { type: [String], default: [] },
  timeLimit: { type: Number, min: 30, max: 900, default: 180 },
  answer: { type: String, default: '', maxlength: 12000 },
  score: { type: Number, min: 0, max: 10, default: 0 },
  feedback: { type: String, default: '', maxlength: 4000 },
  idealAnswerPoints: { type: [String], default: [] },
  improvementTips: { type: [String], default: [] },
  sampleAnswer: { type: String, default: '', maxlength: 3000 },
  timeSpent: { type: Number, min: 0, max: 3600, default: 0 },
  aiPowered: { type: Boolean, default: false },
  usedFallback: { type: Boolean, default: false },
  evaluatingAt: { type: Date, default: null, select: false },
  evaluation: {
    accuracy: { type: Number, min: 0, max: 10, default: 0 },
    clarity: { type: Number, min: 0, max: 10, default: 0 },
    confidence: { type: Number, min: 0, max: 10, default: 0 },
    completeness: { type: Number, min: 0, max: 10, default: 0 },
    depth: { type: Number, min: 0, max: 10, default: 0 },
  },
}, {
  toJSON: {
    transform(_doc, ret) {
      delete ret.evaluatingAt;
      return ret;
    },
  },
  toObject: {
    transform(_doc, ret) {
      delete ret.evaluatingAt;
      return ret;
    },
  },
});

const interviewSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      required: true,
      enum: ROLES,
    },
    experienceLevel: {
      type: String,
      required: true,
      enum: EXPERIENCE_LEVELS,
    },
    mode: {
      type: String,
      enum: ['standard', 'resume-tailored'],
      default: 'standard',
    },
    focus: {
      type: String,
      enum: INTERVIEW_FOCUS,
      default: 'mixed',
    },
    resumeAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ResumeAnalysis',
      default: null,
    },
    questions: [questionSchema],
    overallScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    overallFeedback: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ['in-progress', 'completed'],
      default: 'in-progress',
    },
    totalTimeTaken: {
      type: Number,
      min: 0,
      default: 0,
    },
    aiPowered: {
      type: Boolean,
      default: false,
    },
    usedFallback: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

interviewSchema.index({ userId: 1, createdAt: -1 });
interviewSchema.index({ userId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Interview', interviewSchema);
