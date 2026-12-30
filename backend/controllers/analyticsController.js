const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const Interview = require('../models/Interview');
const { ROLES } = require('../utils/constants');

function roundOrZero(val) {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : 0;
}

function roundOneDecimal(val) {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 10) / 10 : 0;
}

/**
 * @route   GET /api/analytics/overview?range=all|30d|90d&role=
 * @desc    Unified Resume + Interview career analytics using MongoDB aggregations
 */
exports.getOverview = async (req, res, next) => {
  try {
    const allowedRanges = ['all', '30d', '90d'];
    const range = allowedRanges.includes(req.query.range) ? req.query.range : 'all';
    let roleFilter = '';
    if (req.query.role !== undefined && req.query.role !== '') {
      if (typeof req.query.role !== 'string' || !ROLES.includes(req.query.role)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role filter',
          code: 'INVALID_ROLE',
        });
      }
      roleFilter = req.query.role;
    }

    const userObjectId = new mongoose.Types.ObjectId(req.user._id);
    let dateCutoff = null;
    if (range === '30d') {
      dateCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    } else if (range === '90d') {
      dateCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    }

    const resumeMatch = { userId: userObjectId };
    const interviewMatch = { userId: userObjectId };
    if (dateCutoff) {
      resumeMatch.createdAt = { $gte: dateCutoff };
      interviewMatch.createdAt = { $gte: dateCutoff };
    }
    if (roleFilter) {
      interviewMatch.role = roleFilter;
    }

    const [resumeAggArr, interviewAggArr] = await Promise.all([
      ResumeAnalysis.aggregate([
        { $match: resumeMatch },
        { $sort: { createdAt: -1 } },
        { $limit: 200 },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  avgAtsScore: { $avg: '$atsScore' },
                  bestAtsScore: { $max: '$atsScore' },
                  avgKeywordScore: { $avg: '$keywordScore' },
                  avgFormattingScore: { $avg: '$formattingScore' },
                  avgSectionScore: { $avg: '$sectionScore' },
                  avgActionVerbScore: { $avg: '$actionVerbScore' },
                  avgLengthDensityScore: { $avg: '$lengthDensityScore' },
                },
              },
            ],
            trend: [
              { $limit: 15 },
              {
                $project: {
                  _id: 0,
                  id: { $toString: '$_id' },
                  date: '$createdAt',
                  fileName: '$fileName',
                  atsScore: '$atsScore',
                  keywordScore: '$keywordScore',
                  formattingScore: '$formattingScore',
                },
              },
            ],
            topMissingKeywords: [
              { $unwind: '$missingKeywords' },
              { $group: { _id: { $toLower: '$missingKeywords' }, count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
              { $limit: 12 },
              { $project: { _id: 0, keyword: '$_id', count: 1 } },
            ],
            topMatchedKeywords: [
              { $unwind: '$matchedKeywords' },
              { $group: { _id: { $toLower: '$matchedKeywords' }, count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
              { $limit: 12 },
              { $project: { _id: 0, keyword: '$_id', count: 1 } },
            ],
          },
        },
      ]),
      Interview.aggregate([
        { $match: interviewMatch },
        { $sort: { createdAt: -1 } },
        { $limit: 200 },
        {
          $facet: {
            counts: [
              {
                $group: {
                  _id: '$status',
                  count: { $sum: 1 },
                },
              },
            ],
            completedSummary: [
              { $match: { status: 'completed' } },
              {
                $group: {
                  _id: null,
                  completed: { $sum: 1 },
                  avgScore: { $avg: '$overallScore' },
                  bestScore: { $max: '$overallScore' },
                  totalPracticeSeconds: { $sum: '$totalTimeTaken' },
                },
              },
            ],
            trend: [
              { $match: { status: 'completed' } },
              { $limit: 15 },
              {
                $project: {
                  _id: 0,
                  id: { $toString: '$_id' },
                  date: '$createdAt',
                  role: '$role',
                  score: '$overallScore',
                },
              },
            ],
            byRole: [
              { $match: { status: 'completed' } },
              {
                $group: {
                  _id: '$role',
                  count: { $sum: 1 },
                  avgScore: { $avg: '$overallScore' },
                },
              },
              {
                $project: {
                  _id: 0,
                  role: '$_id',
                  count: 1,
                  avgScore: { $round: ['$avgScore', 0] },
                },
              },
              { $sort: { count: -1, avgScore: -1 } },
            ],
            skills: [
              { $unwind: '$questions' },
              {
                $match: {
                  'questions.answer': { $exists: true, $ne: '' },
                },
              },
              {
                $group: {
                  _id: null,
                  answeredCount: { $sum: 1 },
                  accuracy: { $avg: '$questions.evaluation.accuracy' },
                  clarity: { $avg: '$questions.evaluation.clarity' },
                  confidence: { $avg: '$questions.evaluation.confidence' },
                  completeness: { $avg: '$questions.evaluation.completeness' },
                  depth: { $avg: '$questions.evaluation.depth' },
                },
              },
            ],
          },
        },
      ]),
    ]);

    const resumeAgg = resumeAggArr?.[0] || {};
    const interviewAgg = interviewAggArr?.[0] || {};

    const rSum = resumeAgg.summary?.[0] || {};
    const resumeTotal = rSum.total || 0;
    const avgAtsScore = roundOrZero(rSum.avgAtsScore);

    const statusCounts = {};
    for (const c of interviewAgg.counts || []) {
      statusCounts[c._id] = c.count;
    }
    const iSum = interviewAgg.completedSummary?.[0] || {};
    const completed = iSum.completed || 0;
    const inProgress = statusCounts['in-progress'] || 0;
    const totalInterviews = completed + inProgress;
    const avgInterviewScore = roundOrZero(iSum.avgScore);

    const skillRaw = interviewAgg.skills?.[0] || {};
    const skillAverages = {
      accuracy: roundOneDecimal(skillRaw.accuracy),
      clarity: roundOneDecimal(skillRaw.clarity),
      confidence: roundOneDecimal(skillRaw.confidence),
      completeness: roundOneDecimal(skillRaw.completeness),
      depth: roundOneDecimal(skillRaw.depth),
    };

    let careerReadinessScore = 0;
    if (resumeTotal > 0 && completed > 0) {
      careerReadinessScore = Math.round(avgAtsScore * 0.45 + avgInterviewScore * 0.55);
    } else if (resumeTotal > 0) {
      careerReadinessScore = avgAtsScore;
    } else if (completed > 0) {
      careerReadinessScore = avgInterviewScore;
    }

    // Build prioritized weakAreas list from real dimensions
    const candidates = [];
    if (resumeTotal > 0) {
      candidates.push(
        {
          area: 'Keyword Match',
          score: roundOrZero(rSum.avgKeywordScore),
          category: 'resume',
          recommendation: 'Mirror high-frequency technical skills and phrases from each target JD.',
        },
        {
          area: 'Resume Formatting',
          score: roundOrZero(rSum.avgFormattingScore),
          category: 'resume',
          recommendation: 'Use clean bullet points, quantified metrics, and include contact/portfolio links.',
        },
        {
          area: 'Section Completeness',
          score: roundOrZero(rSum.avgSectionScore),
          category: 'resume',
          recommendation: 'Include Summary, Experience, Skills, Projects, Education, and Certifications.',
        },
        {
          area: 'Action Verbs',
          score: roundOrZero(rSum.avgActionVerbScore),
          category: 'resume',
          recommendation: 'Lead every bullet with strong verbs like Architected, Automated, Optimized, or Led.',
        }
      );
    }

    if ((skillRaw.answeredCount || 0) > 0) {
      const skillEntries = [
        ['Technical Accuracy', skillAverages.accuracy, 'Review core fundamentals and edge cases for your target role.'],
        ['Answer Clarity', skillAverages.clarity, 'Structure answers with Context -> Approach -> Outcome.'],
        ['Confidence & Delivery', skillAverages.confidence, 'Practice speaking concise answers aloud without hedging.'],
        ['Completeness', skillAverages.completeness, 'Cover trade-offs, constraints, and follow-up implications.'],
        ['Depth of Insight', skillAverages.depth, 'Explain why choices work under scale and cite concrete examples.'],
      ];
      for (const [label, avgTen, rec] of skillEntries) {
        candidates.push({
          area: label,
          score: Math.round(avgTen * 10),
          category: 'interview',
          recommendation: rec,
        });
      }
    }

    const weakAreas = candidates
      .filter((c) => c.score < 75)
      .sort((a, b) => a.score - b.score)
      .slice(0, 5);

    return res.json({
      success: true,
      data: {
        range,
        role: roleFilter || null,
        resumesFilteredByRole: !roleFilter,
        careerReadinessScore,
        resumes: {
          total: resumeTotal,
          avgAtsScore,
          bestAtsScore: roundOrZero(rSum.bestAtsScore),
          avgKeywordScore: roundOrZero(rSum.avgKeywordScore),
          avgFormattingScore: roundOrZero(rSum.avgFormattingScore),
          trend: (resumeAgg.trend || []).slice().reverse(),
          topMissingKeywords: resumeAgg.topMissingKeywords || [],
          topMatchedKeywords: resumeAgg.topMatchedKeywords || [],
        },
        interviews: {
          total: totalInterviews,
          completed,
          inProgress,
          avgScore: avgInterviewScore,
          bestScore: roundOrZero(iSum.bestScore),
          totalPracticeSeconds: iSum.totalPracticeSeconds || 0,
          trend: (interviewAgg.trend || []).slice().reverse(),
          byRole: interviewAgg.byRole || [],
          skillAverages,
        },
        weakAreas,
      },
    });
  } catch (error) {
    return next(error);
  }
};
