const mongoose = require('mongoose');
const { COVER_LETTER_TONES } = require('../utils/constants');

const bulletImprovementSchema = new mongoose.Schema(
  {
    original: { type: String, default: '', maxlength: 1200 },
    improved: { type: String, default: '', maxlength: 1200 },
  },
  { _id: false }
);

const improvedVersionSchema = new mongoose.Schema(
  {
    improvedSummary: { type: String, default: '', maxlength: 4000 },
    improvedBulletPoints: { type: [bulletImprovementSchema], default: [] },
    suggestedSkillsSection: { type: [String], default: [] },
    additionalSections: { type: [String], default: [] },
    overallTips: { type: String, default: '', maxlength: 2000 },
    generatedAt: { type: Date },
    aiPowered: { type: Boolean, default: false },
    usedFallback: { type: Boolean, default: false },
  },
  { _id: false }
);

const coverLetterSchema = new mongoose.Schema({
  companyName: { type: String, required: true, trim: true, maxlength: 120 },
  hiringManager: { type: String, default: '', trim: true, maxlength: 120 },
  tone: { type: String, enum: COVER_LETTER_TONES, default: 'professional' },
  subjectLine: { type: String, default: '', maxlength: 200 },
  content: { type: String, required: true, maxlength: 10000 },
  aiPowered: { type: Boolean, default: false },
  usedFallback: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

const resumeAnalysisSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    resumeText: {
      type: String,
      required: true,
      maxlength: 100000,
    },
    jobDescription: {
      type: String,
      required: true,
      maxlength: 16000,
    },
    atsScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    keywordScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    formattingScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    sectionScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    actionVerbScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    lengthDensityScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    wordCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    bulletCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    hasMetrics: {
      type: Boolean,
      default: false,
    },
    matchedKeywords: {
      type: [String],
      default: [],
    },
    missingKeywords: {
      type: [String],
      default: [],
    },
    suggestions: {
      type: [String],
      default: [],
    },
    // Mixed supports both structured objects and legacy JSON strings from older records
    aiAnalysis: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    aiPowered: {
      type: Boolean,
      default: false,
    },
    usedFallback: {
      type: Boolean,
      default: false,
    },
    sectionAnalysis: {
      hasContact: { type: Boolean, default: false },
      hasSummary: { type: Boolean, default: false },
      hasExperience: { type: Boolean, default: false },
      hasEducation: { type: Boolean, default: false },
      hasSkills: { type: Boolean, default: false },
      hasProjects: { type: Boolean, default: false },
      hasCertifications: { type: Boolean, default: false },
    },
    actionVerbsUsed: {
      type: [String],
      default: [],
    },
    actionVerbsMissing: {
      type: [String],
      default: [],
    },
    improvedVersion: {
      type: improvedVersionSchema,
      default: null,
    },
    coverLetters: {
      type: [coverLetterSchema],
      default: [],
    },
    improvingAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.improvingAt;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.improvingAt;
        return ret;
      },
    },
  }
);

resumeAnalysisSchema.index({ userId: 1, createdAt: -1 });
resumeAnalysisSchema.index({ userId: 1, atsScore: -1 });

module.exports = mongoose.model('ResumeAnalysis', resumeAnalysisSchema);
