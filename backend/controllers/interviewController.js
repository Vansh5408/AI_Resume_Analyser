const mongoose = require('mongoose');
const Interview = require('../models/Interview');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const User = require('../models/User');
const { isAiConfigured, generateInterviewQuestions, evaluateAnswer } = require('../utils/openai');
const {
  ROLES,
  EXPERIENCE_LEVELS,
  INTERVIEW_FOCUS,
  isNonEmptyString,
  isValidObjectId,
  clampScore,
  clampNumber,
  parsePagination,
  redactSensitiveText,
  consumeAiQuota,
  createRequestAbortController,
  buildOverallFeedback,
} = require('../utils/constants');

const EVALUATE_LEASE_MS = 90 * 1000;

const ANSWERED_COUNT_EXPR = {
  $size: {
    $filter: {
      input: { $cond: [{ $isArray: '$questions' }, '$questions', []] },
      as: 'q',
      cond: {
        $gt: [
          {
            $strLenCP: {
              $trim: {
                input: {
                  $cond: [
                    { $eq: [{ $type: '$$q.answer' }, 'string'] },
                    '$$q.answer',
                    '',
                  ],
                },
              },
            },
          },
          0,
        ],
      },
    },
  },
};

function serializeInterview(doc) {
  const id = doc._id.toString();
  const questions = (doc.questions || []).map((q) => {
    const qid = q._id.toString();
    return {
      _id: qid,
      id: qid,
      question: q.question,
      type: q.type,
      difficulty: q.difficulty,
      expectedTopics: q.expectedTopics || [],
      timeLimit: q.timeLimit ?? 180,
      answer: q.answer || '',
      score: q.score ?? 0,
      feedback: q.feedback || '',
      idealAnswerPoints: q.idealAnswerPoints || [],
      improvementTips: q.improvementTips || [],
      sampleAnswer: q.sampleAnswer || '',
      timeSpent: q.timeSpent ?? 0,
      aiPowered: Boolean(q.aiPowered),
      usedFallback: Boolean(q.usedFallback),
      evaluation: {
        accuracy: q.evaluation?.accuracy ?? 0,
        clarity: q.evaluation?.clarity ?? 0,
        confidence: q.evaluation?.confidence ?? 0,
        completeness: q.evaluation?.completeness ?? 0,
        depth: q.evaluation?.depth ?? 0,
      },
    };
  });

  return {
    _id: id,
    id,
    role: doc.role,
    experienceLevel: doc.experienceLevel,
    mode: doc.mode || 'standard',
    focus: doc.focus || 'mixed',
    resumeAnalysisId: doc.resumeAnalysisId ? doc.resumeAnalysisId.toString() : null,
    questions,
    overallScore: doc.overallScore ?? 0,
    overallFeedback: doc.overallFeedback || '',
    status: doc.status,
    totalTimeTaken: doc.totalTimeTaken ?? 0,
    aiPowered: Boolean(doc.aiPowered),
    usedFallback: Boolean(doc.usedFallback),
    createdAt: doc.createdAt,
  };
}

function buildFallbackEvaluation(answer, questionText) {
  const trimmed = answer.trim();
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const hasStructure = /\b(first|second|because|example|result|for instance|trade-?off|therefore|however)\b/i.test(trimmed);

  // Length + structure heuristic so short/empty-ish answers don't falsely earn 5/10
  let base = 2;
  if (words >= 80) base = 6;
  else if (words >= 45) base = 5;
  else if (words >= 20) base = 4;
  else if (words >= 10) base = 3;

  if (hasStructure && words >= 20) base = Math.min(7, base + 1);

  return {
    score: base,
    accuracy: base,
    clarity: hasStructure ? Math.min(7, base + 1) : base,
    confidence: words >= 30 ? base : Math.max(2, base - 1),
    completeness: words >= 60 ? base : Math.max(1, base - 1),
    depth: words >= 80 ? base : Math.max(1, base - 1),
    feedback:
      'AI evaluation is temporarily unavailable, so this score reflects an automated length and structure estimate only. ' +
      (words < 30
        ? 'Expand your answer with concrete reasoning, technical details, and a specific example.'
        : 'Consider reviewing your answer against core concepts and real-world trade-offs for this question.'),
    idealAnswerPoints: [
      `Directly address the core concept in: "${questionText.slice(0, 80)}${questionText.length > 80 ? '...' : ''}"`,
      'Walk through concrete trade-offs or step-by-step reasoning',
      'Include a measurable example from your own work or projects',
    ],
    improvementTips: [
      'Use a clear structure (Context -> Approach -> Outcome) so reviewers can follow easily.',
      'Quantify results or constraints whenever possible.',
    ],
    sampleAnswer: '',
  };
}

/**
 * @route   POST /api/interview/start
 * @desc    Start a new interview session (validates enums/count/focus BEFORE OpenAI)
 */
exports.startInterview = async (req, res, next) => {
  try {
    const {
      role,
      experienceLevel,
      questionCount = 5,
      focus = 'mixed',
      resumeAnalysisId = null,
    } = req.body || {};

    if (typeof role !== 'string' || !ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid role',
        code: 'VALIDATION_ERROR',
      });
    }

    if (typeof experienceLevel !== 'string' || !EXPERIENCE_LEVELS.includes(experienceLevel)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid experience level',
        code: 'VALIDATION_ERROR',
      });
    }

    let parsedCount = NaN;
    if (typeof questionCount === 'number' && Number.isFinite(questionCount)) {
      parsedCount = questionCount;
    } else if (typeof questionCount === 'string' && /^\d+$/.test(questionCount)) {
      parsedCount = Number.parseInt(questionCount, 10);
    }
    if (!Number.isInteger(parsedCount) || parsedCount < 3 || parsedCount > 8) {
      return res.status(400).json({
        success: false,
        message: 'Question count must be an integer between 3 and 8',
        code: 'VALIDATION_ERROR',
      });
    }

    if (typeof focus !== 'string' || !INTERVIEW_FOCUS.includes(focus)) {
      return res.status(400).json({
        success: false,
        message: `Focus must be one of: ${INTERVIEW_FOCUS.join(', ')}`,
        code: 'VALIDATION_ERROR',
      });
    }

    let resumeContext = null;
    let linkedAnalysisId = null;
    if (resumeAnalysisId !== null && resumeAnalysisId !== '' && resumeAnalysisId !== undefined) {
      if (!isValidObjectId(resumeAnalysisId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid resume analysis ID',
          code: 'INVALID_ID',
        });
      }
      const analysis = await ResumeAnalysis.findOne({
        _id: resumeAnalysisId,
        userId: req.user._id,
      })
        .select('resumeText jobDescription missingKeywords')
        .lean();

      if (!analysis) {
        return res.status(404).json({
          success: false,
          message: 'Selected resume analysis not found',
          code: 'NOT_FOUND',
        });
      }
      resumeContext = analysis;
      linkedAnalysisId = analysis._id;
    }

    const mode = resumeContext ? 'resume-tailored' : 'standard';

    if (isAiConfigured()) {
      const allowed = await consumeAiQuota(User, req.user._id);
      if (!allowed) {
        return res.status(429).json({
          success: false,
          message: 'Daily AI usage quota exceeded. Please try again tomorrow.',
          code: 'AI_DAILY_QUOTA_EXCEEDED',
        });
      }
    }

    let questions;
    let aiPowered = false;
    let usedFallback = false;

    const { controller: abortController, cleanup: cleanupAbort } = createRequestAbortController(res);
    try {
      questions = await generateInterviewQuestions(role, experienceLevel, parsedCount, {
        focus,
        resumeContext,
        userId: req.user._id,
        signal: abortController.signal,
      });
      if (questions && questions.length > 0) {
        aiPowered = true;
      }
    } catch (aiError) {
      if (abortController.signal.aborted) {
        return undefined;
      }
      console.warn(
        'AI question generation unavailable (using curated fallback):',
        redactSensitiveText(aiError?.message)
      );
    } finally {
      cleanupAbort();
    }

    const validAiQuestions = Array.isArray(questions)
      ? questions.filter((q) => q && typeof q.question === 'string' && q.question.trim().length > 0)
      : [];

    if (validAiQuestions.length === 0) {
      aiPowered = false;
      usedFallback = true;
      questions = getFallbackQuestions(role, experienceLevel, parsedCount, focus, resumeContext);
    } else if (validAiQuestions.length < parsedCount) {
      aiPowered = true;
      usedFallback = true;
      const fallbackPool = getFallbackQuestions(
        role,
        experienceLevel,
        parsedCount + validAiQuestions.length,
        focus,
        resumeContext
      );
      const seen = new Set(validAiQuestions.map((q) => q.question.trim().toLowerCase()));
      const padded = [...validAiQuestions];
      for (const candidate of fallbackPool) {
        if (padded.length >= parsedCount) break;
        const key = candidate.question.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          padded.push(candidate);
        }
      }
      questions = padded.slice(0, parsedCount);
    } else {
      aiPowered = true;
      questions = validAiQuestions.slice(0, parsedCount);
    }

    const interview = await Interview.create({
      userId: req.user._id,
      role,
      experienceLevel,
      mode,
      focus,
      resumeAnalysisId: linkedAnalysisId,
      questions: questions.map((q) => ({
        question: q.question.trim().slice(0, 2000),
        type: q.type || 'technical',
        difficulty: q.difficulty || 'medium',
        expectedTopics: Array.isArray(q.expectedTopics)
          ? q.expectedTopics
              .filter((t) => typeof t === 'string' && t.trim().length > 0)
              .map((t) => t.trim().slice(0, 80))
          : [],
        timeLimit: q.timeLimit || 180,
      })),
      status: 'in-progress',
      aiPowered,
      usedFallback,
    });

    return res.status(201).json({
      success: true,
      data: {
        _id: interview._id.toString(),
        id: interview._id.toString(),
        role: interview.role,
        experienceLevel: interview.experienceLevel,
        mode: interview.mode,
        focus: interview.focus,
        status: interview.status,
        resumeAnalysisId: interview.resumeAnalysisId ? interview.resumeAnalysisId.toString() : null,
        questions: interview.questions.map((q) => ({
          id: q._id.toString(),
          question: q.question,
          type: q.type,
          difficulty: q.difficulty,
          expectedTopics: q.expectedTopics || [],
          timeLimit: q.timeLimit ?? 180,
        })),
        aiPowered: interview.aiPowered,
        usedFallback: interview.usedFallback,
        createdAt: interview.createdAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   POST /api/interview/evaluate
 * @desc    Evaluate a single answer with atomic write and duplicate-submission protection
 */
exports.evaluateInterviewAnswer = async (req, res, next) => {
  try {
    const { interviewId, questionId, answer, timeSpent } = req.body || {};

    if (!isValidObjectId(interviewId) || !isValidObjectId(questionId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid interview ID and question ID are required',
        code: 'INVALID_ID',
      });
    }

    if (!isNonEmptyString(answer) || answer.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an answer of at least 5 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    const trimmedAnswer = answer.trim();
    if (trimmedAnswer.length > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Answer must be at most 10,000 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    let parsedTimeSpent = 0;
    if (typeof timeSpent === 'number' && Number.isFinite(timeSpent)) {
      parsedTimeSpent = timeSpent;
    } else if (typeof timeSpent === 'string' && timeSpent.trim() !== '') {
      const numeric = Number(timeSpent.trim());
      if (Number.isFinite(numeric)) {
        parsedTimeSpent = numeric;
      }
    }
    const safeTimeSpent = Math.round(clampNumber(parsedTimeSpent, 0, 3600, 0));

    // Pre-check ownership, status, and whether this question was already submitted
    const interview = await Interview.findOne({
      _id: interviewId,
      userId: req.user._id,
    }).lean();

    if (!interview) {
      return res.status(404).json({
        success: false,
        message: 'Interview not found',
        code: 'NOT_FOUND',
      });
    }

    if (interview.status === 'completed') {
      return res.status(409).json({
        success: false,
        message: 'This interview is already completed and cannot be modified',
        code: 'INTERVIEW_COMPLETED',
      });
    }

    const targetQuestion = interview.questions.find((q) => q._id.toString() === questionId);
    if (!targetQuestion) {
      return res.status(404).json({
        success: false,
        message: 'Question not found',
        code: 'NOT_FOUND',
      });
    }

    if (targetQuestion.answer && targetQuestion.answer.trim().length > 0) {
      return res.status(409).json({
        success: false,
        message: 'This question has already been evaluated',
        code: 'ALREADY_ANSWERED',
      });
    }

    const now = new Date();
    const staleBefore = new Date(now.getTime() - EVALUATE_LEASE_MS);
    const questionObjectId = new mongoose.Types.ObjectId(questionId);

    // Atomically claim an evaluation lease so concurrent submissions don't trigger duplicate OpenAI calls
    const claimed = await Interview.findOneAndUpdate(
      {
        _id: interviewId,
        userId: req.user._id,
        status: 'in-progress',
        questions: {
          $elemMatch: {
            _id: questionObjectId,
            $and: [
              { $or: [{ answer: '' }, { answer: { $exists: false } }] },
              {
                $or: [
                  { evaluatingAt: null },
                  { evaluatingAt: { $exists: false } },
                  { evaluatingAt: { $lte: staleBefore } },
                ],
              },
            ],
          },
        },
      },
      { $set: { 'questions.$.evaluatingAt': now } },
      { new: true, projection: { _id: 1 } }
    ).lean();

    if (!claimed) {
      const latest = await Interview.findOne({ _id: interviewId, userId: req.user._id })
        .select('status questions._id questions.answer')
        .lean();
      if (!latest) {
        return res.status(404).json({
          success: false,
          message: 'Interview not found',
          code: 'NOT_FOUND',
        });
      }
      if (latest.status === 'completed') {
        return res.status(409).json({
          success: false,
          message: 'This interview is already completed and cannot be modified',
          code: 'INTERVIEW_COMPLETED',
        });
      }
      const latestQ = (latest.questions || []).find((q) => q._id.toString() === questionId);
      if (!latestQ) {
        return res.status(404).json({
          success: false,
          message: 'Question not found',
          code: 'NOT_FOUND',
        });
      }
      if (latestQ.answer && latestQ.answer.trim().length > 0) {
        return res.status(409).json({
          success: false,
          message: 'This question has already been evaluated',
          code: 'ALREADY_ANSWERED',
        });
      }
      return res.status(409).json({
        success: false,
        message: 'This question is currently being evaluated. Please wait.',
        code: 'EVALUATION_IN_PROGRESS',
      });
    }

    let leaseCleared = false;
    let updated;
    let score;
    let accuracy;
    let clarity;
    let confidence;
    let completeness;
    let depth;
    let feedback;
    let idealAnswerPoints;
    let improvementTips;
    let sampleAnswer;
    let aiPowered = false;
    let usedFallback = false;

    try {
      if (isAiConfigured()) {
        const allowed = await consumeAiQuota(User, req.user._id);
        if (!allowed) {
          return res.status(429).json({
            success: false,
            message: 'Daily AI usage quota exceeded. Please try again tomorrow.',
            code: 'AI_DAILY_QUOTA_EXCEEDED',
          });
        }
      }

      let rawEval;
      const { controller: abortController, cleanup: cleanupAbort } = createRequestAbortController(res);
      try {
        rawEval = await evaluateAnswer(
          targetQuestion.question,
          trimmedAnswer,
          interview.role,
          interview.experienceLevel,
          {
            userId: req.user._id,
            signal: abortController.signal,
          }
        );
        aiPowered = true;
      } catch (aiError) {
        if (abortController.signal.aborted) {
          return undefined;
        }
        usedFallback = true;
        console.warn(
          'AI evaluation unavailable (using heuristic fallback):',
          redactSensitiveText(aiError?.message)
        );
        rawEval = buildFallbackEvaluation(trimmedAnswer, targetQuestion.question);
      } finally {
        cleanupAbort();
      }

      // Never use `|| 5` — legitimate 0 scores must be preserved!
      score = clampScore(rawEval.score, 5, 10);
      accuracy = clampScore(rawEval.accuracy, score, 10);
      clarity = clampScore(rawEval.clarity, score, 10);
      confidence = clampScore(rawEval.confidence, score, 10);
      completeness = clampScore(rawEval.completeness, score, 10);
      depth = clampScore(rawEval.depth, score, 10);
      feedback = typeof rawEval.feedback === 'string' ? rawEval.feedback.slice(0, 4000) : '';
      idealAnswerPoints = Array.isArray(rawEval.idealAnswerPoints)
        ? rawEval.idealAnswerPoints.slice(0, 8)
        : [];
      improvementTips = Array.isArray(rawEval.improvementTips)
        ? rawEval.improvementTips.slice(0, 8)
        : [];
      sampleAnswer = typeof rawEval.sampleAnswer === 'string' ? rawEval.sampleAnswer.slice(0, 3000) : '';

      const questionUpdate = {
        'questions.$.answer': trimmedAnswer,
        'questions.$.timeSpent': safeTimeSpent,
        'questions.$.score': score,
        'questions.$.feedback': feedback,
        'questions.$.idealAnswerPoints': idealAnswerPoints,
        'questions.$.improvementTips': improvementTips,
        'questions.$.sampleAnswer': sampleAnswer,
        'questions.$.aiPowered': aiPowered,
        'questions.$.usedFallback': usedFallback,
        'questions.$.evaluatingAt': null,
        'questions.$.evaluation': {
          accuracy,
          clarity,
          confidence,
          completeness,
          depth,
        },
      };
      if (usedFallback) {
        questionUpdate.usedFallback = true;
      }

      // Atomic positional update prevents concurrent /evaluate calls from clobbering each other
      updated = await Interview.findOneAndUpdate(
        {
          _id: interviewId,
          userId: req.user._id,
          status: 'in-progress',
          questions: {
            $elemMatch: {
              _id: questionObjectId,
              evaluatingAt: now,
              $or: [{ answer: '' }, { answer: { $exists: false } }],
            },
          },
        },
        {
          $set: questionUpdate,
        },
        { new: true }
      );

      if (!updated) {
        return res.status(409).json({
          success: false,
          message: 'Question was already submitted or interview was closed',
          code: 'CONFLICT',
        });
      }
      leaseCleared = true;
    } finally {
      if (!leaseCleared) {
        await Interview.updateOne(
          {
            _id: interviewId,
            userId: req.user._id,
            questions: {
              $elemMatch: {
                _id: questionObjectId,
                evaluatingAt: now,
              },
            },
          },
          { $set: { 'questions.$.evaluatingAt': null } }
        ).catch(() => {});
      }
    }

    const totalQuestions = updated.questions.length;
    const allAnswered =
      totalQuestions > 0 && updated.questions.every((q) => q.answer && q.answer.trim().length > 0);

    let overallScore = null;
    let overallFeedback = null;
    let interviewCompleted = false;

    if (allAnswered) {
      const sumScore = updated.questions.reduce((sum, q) => sum + (q.score ?? 0), 0);
      const computedOverallScore = Math.round((sumScore / totalQuestions) * 10);
      const totalTimeTaken = updated.questions.reduce((sum, q) => sum + (q.timeSpent || 0), 0);
      const computedOverallFeedback = buildOverallFeedback(computedOverallScore);

      const completedDoc = await Interview.findOneAndUpdate(
        { _id: interviewId, userId: req.user._id, status: 'in-progress' },
        {
          $set: {
            status: 'completed',
            overallScore: computedOverallScore,
            totalTimeTaken,
            overallFeedback: computedOverallFeedback,
          },
        },
        { new: true }
      ).lean();

      if (completedDoc) {
        overallScore = completedDoc.overallScore ?? computedOverallScore;
        overallFeedback = completedDoc.overallFeedback || computedOverallFeedback;
        interviewCompleted = true;
      } else {
        const persisted = await Interview.findOne({
          _id: interviewId,
          userId: req.user._id,
        })
          .select('status overallScore overallFeedback totalTimeTaken')
          .lean();

        if (persisted?.status === 'completed') {
          interviewCompleted = true;
          overallScore = persisted.overallScore ?? 0;
          overallFeedback = persisted.overallFeedback || '';
        }
      }
    }

    return res.json({
      success: true,
      data: {
        questionId,
        score,
        evaluation: { accuracy, clarity, confidence, completeness, depth },
        feedback,
        improvementTips,
        idealAnswerPoints,
        sampleAnswer,
        interviewCompleted,
        overallScore,
        overallFeedback,
        aiPowered,
        usedFallback,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   POST /api/interview/:id/finish
 * @desc    End an in-progress interview early (>= 1 answered question)
 */
exports.finishInterview = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid interview ID',
        code: 'INVALID_ID',
      });
    }

    const MAX_ATTEMPTS = 3;
    let updated = null;

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const interview = await Interview.findOne({
        _id: req.params.id,
        userId: req.user._id,
      }).lean();

      if (!interview) {
        return res.status(404).json({
          success: false,
          message: 'Interview not found',
          code: 'NOT_FOUND',
        });
      }

      if (interview.status === 'completed') {
        return res.status(409).json({
          success: false,
          message: 'Interview is already completed',
          code: 'INTERVIEW_COMPLETED',
        });
      }

      const answered = (interview.questions || []).filter(
        (q) => typeof q.answer === 'string' && q.answer.trim().length > 0
      );
      if (answered.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Answer at least one question before finishing the interview',
          code: 'NO_ANSWERS',
        });
      }

      const sumScore = answered.reduce((sum, q) => sum + (q.score ?? 0), 0);
      const overallScore = Math.round((sumScore / answered.length) * 10);
      const totalTimeTaken = answered.reduce((sum, q) => sum + (q.timeSpent || 0), 0);
      const overallFeedback =
        answered.length === interview.questions.length
          ? buildOverallFeedback(overallScore)
          : `Completed early (${answered.length}/${interview.questions.length} questions answered). ` +
            buildOverallFeedback(overallScore);

      updated = await Interview.findOneAndUpdate(
        {
          _id: req.params.id,
          userId: req.user._id,
          status: 'in-progress',
          $expr: {
            $eq: [ANSWERED_COUNT_EXPR, answered.length],
          },
        },
        {
          $set: {
            status: 'completed',
            overallScore,
            totalTimeTaken,
            overallFeedback,
          },
        },
        { new: true }
      ).lean();

      if (updated) break;
    }

    if (!updated) {
      const latest = await Interview.findOne({
        _id: req.params.id,
        userId: req.user._id,
      })
        .select('status')
        .lean();

      if (!latest) {
        return res.status(404).json({
          success: false,
          message: 'Interview not found',
          code: 'NOT_FOUND',
        });
      }
      if (latest.status === 'completed') {
        return res.status(409).json({
          success: false,
          message: 'Interview was already finished',
          code: 'INTERVIEW_COMPLETED',
        });
      }
      return res.status(409).json({
        success: false,
        message: 'Interview changed concurrently. Please try finishing again.',
        code: 'CONFLICT',
      });
    }

    return res.json({
      success: true,
      data: serializeInterview(updated),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/interview/history
 * @desc    Paginated, filterable interview history
 */
exports.getHistory = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 50);
    const filter = { userId: new mongoose.Types.ObjectId(req.user._id) };

    if (typeof req.query.role === 'string' && ROLES.includes(req.query.role)) {
      filter.role = req.query.role;
    }

    if (req.query.status === 'in-progress' || req.query.status === 'completed') {
      filter.status = req.query.status;
    }

    const [rows, total] = await Promise.all([
      Interview.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $project: {
            role: 1,
            experienceLevel: 1,
            mode: { $ifNull: ['$mode', 'standard'] },
            focus: { $ifNull: ['$focus', 'mixed'] },
            status: 1,
            overallScore: { $ifNull: ['$overallScore', 0] },
            totalQuestions: {
              $cond: [{ $isArray: '$questions' }, { $size: '$questions' }, 0],
            },
            answeredCount: ANSWERED_COUNT_EXPR,
            totalTimeTaken: { $ifNull: ['$totalTimeTaken', 0] },
            aiPowered: { $ifNull: ['$aiPowered', false] },
            createdAt: 1,
          },
        },
      ]),
      Interview.countDocuments(filter),
    ]);

    const data = rows.map((row) => {
      const id = row._id.toString();
      return {
        _id: id,
        id,
        role: row.role,
        experienceLevel: row.experienceLevel,
        mode: row.mode || 'standard',
        focus: row.focus || 'mixed',
        status: row.status,
        overallScore: row.overallScore ?? 0,
        totalQuestions: row.totalQuestions ?? 0,
        answeredCount: row.answeredCount ?? 0,
        totalTimeTaken: row.totalTimeTaken ?? 0,
        aiPowered: Boolean(row.aiPowered),
        createdAt: row.createdAt,
      };
    });

    return res.json({
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/interview/:id
 * @desc    Get specific interview details including all question feedback
 */
exports.getInterview = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid interview ID',
        code: 'INVALID_ID',
      });
    }

    const interview = await Interview.findOne({
      _id: req.params.id,
      userId: req.user._id,
    }).lean();

    if (!interview) {
      return res.status(404).json({
        success: false,
        message: 'Interview not found',
        code: 'NOT_FOUND',
      });
    }

    return res.json({
      success: true,
      data: serializeInterview(interview),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   DELETE /api/interview/:id
 * @desc    Delete an interview session
 */
exports.deleteInterview = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid interview ID',
        code: 'INVALID_ID',
      });
    }

    const interview = await Interview.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!interview) {
      return res.status(404).json({
        success: false,
        message: 'Interview not found',
        code: 'NOT_FOUND',
      });
    }

    return res.json({
      success: true,
      message: 'Interview deleted successfully',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/interview/analytics/summary
 * @desc    Backward-compatible interview analytics using MongoDB aggregation
 */
exports.getAnalytics = async (req, res, next) => {
  try {
    const [result] = await Interview.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(req.user._id),
          status: 'completed',
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalInterviews: { $sum: 1 },
                avgScore: { $avg: '$overallScore' },
              },
            },
          ],
          scoreTrend: [
            { $limit: 10 },
            {
              $project: {
                _id: 0,
                date: '$createdAt',
                score: '$overallScore',
                role: '$role',
              },
            },
          ],
          byRole: [
            {
              $group: {
                _id: '$role',
                avgScore: { $avg: '$overallScore' },
                count: { $sum: 1 },
              },
            },
            {
              $project: {
                _id: 0,
                role: '$_id',
                avgScore: { $round: ['$avgScore', 0] },
                count: 1,
              },
            },
            { $sort: { count: -1, avgScore: -1 } },
          ],
        },
      },
    ]);

    const summary = result?.summary?.[0] || { totalInterviews: 0, avgScore: 0 };
    const scoreTrend = (result?.scoreTrend || []).slice().reverse();

    return res.json({
      success: true,
      data: {
        totalInterviews: summary.totalInterviews,
        avgScore: Math.round(summary.avgScore || 0),
        scoreTrend,
        byRole: result?.byRole || [],
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Experience-level & focus-aware curated fallback questions
 */
function getFallbackQuestions(role, experienceLevel, count = 5, focus = 'mixed', resumeContext = null) {
  const isSenior = experienceLevel === '3-5 Years' || experienceLevel === 'Senior (5+)';
  const difficulty = isSenior ? 'hard' : experienceLevel === '1-2 Years' ? 'medium' : 'easy';

  const techBank = {
    'Frontend Developer': [
      { question: 'Explain the difference between CSS Flexbox and Grid and when you would choose each.', type: 'technical', difficulty: 'easy', expectedTopics: ['layout', '1D vs 2D', 'responsiveness'] },
      { question: 'How does React reconciliation work and how do you avoid unnecessary re-renders?', type: 'technical', difficulty: 'medium', expectedTopics: ['keys', 'memoization', 'state colocation'] },
      { question: 'Explain JavaScript closures and the event loop with a practical frontend bug they can cause.', type: 'technical', difficulty: 'medium', expectedTopics: ['closures', 'microtasks', 'stale state'] },
      { question: 'How would you optimize Core Web Vitals (LCP, INP, CLS) on a content-heavy SPA?', type: 'technical', difficulty: 'hard', expectedTopics: ['code splitting', 'caching', 'layout shift'] },
      { question: 'Design a reusable, accessible autocomplete/combobox component handling keyboard navigation and async search.', type: 'technical', difficulty: 'hard', expectedTopics: ['ARIA', 'debouncing', 'race conditions'] },
    ],
    'Backend Developer': [
      { question: 'Explain the difference between SQL and NoSQL databases and how you decide between them.', type: 'technical', difficulty: 'easy', expectedTopics: ['transactions', 'schema', 'query patterns'] },
      { question: 'What principles make a RESTful API reliable, idempotent, and easy to evolve?', type: 'technical', difficulty: 'medium', expectedTopics: ['status codes', 'idempotency', 'pagination'] },
      { question: 'How do you design secure authentication, authorization, and token revocation in a web API?', type: 'technical', difficulty: 'medium', expectedTopics: ['JWT', 'RBAC', 'revocation'] },
      { question: 'How would you diagnose and optimize a slow database query causing p99 latency spikes?', type: 'technical', difficulty: 'hard', expectedTopics: ['indexes', 'explain plan', 'N+1'] },
      { question: 'Design a rate limiter that works consistently across multiple stateless API instances.', type: 'technical', difficulty: 'hard', expectedTopics: ['Redis', 'sliding window', 'fail-open'] },
    ],
    'Full Stack Developer': [
      { question: 'Walk through the complete lifecycle of an authenticated HTTP request from browser to database and back.', type: 'technical', difficulty: 'easy', expectedTopics: ['DNS/TLS', 'CORS', 'middleware', 'DB'] },
      { question: 'What are the most critical security vulnerabilities in modern full-stack web apps and how do you mitigate them?', type: 'technical', difficulty: 'medium', expectedTopics: ['XSS', 'CSRF', 'injection', 'auth'] },
      { question: 'How do you keep API contracts and validation synchronized between frontend and backend?', type: 'technical', difficulty: 'medium', expectedTopics: ['schemas', 'error envelopes', 'versioning'] },
      { question: 'Design a scalable real-time notification system supporting both online sockets and offline catch-up.', type: 'technical', difficulty: 'hard', expectedTopics: ['WebSockets', 'queues', 'idempotency'] },
      { question: 'How do you approach zero-downtime database migrations in a continuously deployed full-stack app?', type: 'technical', difficulty: 'hard', expectedTopics: ['expand-contract', 'backfill', 'rollback'] },
    ],
    'Data Scientist': [
      { question: 'Explain the bias-variance tradeoff and how you detect underfitting vs overfitting.', type: 'technical', difficulty: 'easy', expectedTopics: ['cross-validation', 'regularization', 'curves'] },
      { question: 'How do you handle missing data and class imbalance in a real-world tabular dataset?', type: 'technical', difficulty: 'medium', expectedTopics: ['imputation', 'SMOTE', 'PR-AUC'] },
      { question: 'Compare precision, recall, F1, and ROC-AUC. Which metric would you pick for fraud detection?', type: 'technical', difficulty: 'medium', expectedTopics: ['false negatives', 'thresholds', 'cost'] },
      { question: 'How do you design and evaluate an online A/B test when novelty effects or interference exist?', type: 'technical', difficulty: 'hard', expectedTopics: ['power', 'guardrails', 'randomization'] },
      { question: 'How would you monitor a production ML model for data drift and decide when to retrain?', type: 'technical', difficulty: 'hard', expectedTopics: ['PSI', 'shadow mode', 'feedback loops'] },
    ],
    'DevOps Engineer': [
      { question: 'Explain the difference between containers and virtual machines and when each is appropriate.', type: 'technical', difficulty: 'easy', expectedTopics: ['isolation', 'kernel', 'density'] },
      { question: 'Describe a CI/CD pipeline with automated checks, secret handling, and safe rollback steps.', type: 'technical', difficulty: 'medium', expectedTopics: ['tests', 'artifacts', 'canary'] },
      { question: 'Which golden signals and alerting rules do you prioritize when monitoring a production API?', type: 'technical', difficulty: 'medium', expectedTopics: ['latency', 'errors', 'saturation', 'SLOs'] },
      { question: 'How would you debug intermittent 502 errors between a load balancer and Kubernetes pods?', type: 'technical', difficulty: 'hard', expectedTopics: ['readiness probes', 'keep-alive', 'OOMKill'] },
      { question: 'How do you manage Infrastructure as Code drift and multi-environment state securely?', type: 'technical', difficulty: 'hard', expectedTopics: ['Terraform state', 'locking', 'least privilege'] },
    ],
    'Mobile Developer': [
      { question: 'Compare native vs cross-platform mobile development and explain key trade-offs.', type: 'technical', difficulty: 'easy', expectedTopics: ['performance', 'ecosystem', 'team velocity'] },
      { question: 'What best practices keep scrolling smooth and battery usage low in a mobile app?', type: 'technical', difficulty: 'medium', expectedTopics: ['virtualization', 'main thread', 'networking'] },
      { question: 'How do you store sensitive user tokens securely on iOS and Android devices?', type: 'technical', difficulty: 'medium', expectedTopics: ['Keychain', 'Keystore', 'biometrics'] },
      { question: 'Design an offline-first sync strategy with conflict resolution for flaky mobile networks.', type: 'technical', difficulty: 'hard', expectedTopics: ['queueing', 'ETags', 'CRDT/LWW'] },
      { question: 'How do you safely roll out breaking API changes when users stay on older app versions?', type: 'technical', difficulty: 'hard', expectedTopics: ['versioning', 'feature flags', 'graceful upgrade'] },
    ],
    'UI/UX Designer': [
      { question: 'Walk through your design process from user discovery to engineering handoff.', type: 'technical', difficulty: 'easy', expectedTopics: ['research', 'wireframes', 'validation'] },
      { question: 'Explain key WCAG accessibility principles you check before approving a UI.', type: 'technical', difficulty: 'medium', expectedTopics: ['contrast', 'keyboard', 'focus', 'screen readers'] },
      { question: 'How do you structure and govern a design system across multiple product squads?', type: 'technical', difficulty: 'medium', expectedTopics: ['tokens', 'variants', 'documentation'] },
      { question: 'How do you design usability tests that uncover real friction without leading participants?', type: 'technical', difficulty: 'medium', expectedTopics: ['tasks', 'metrics', 'synthesis'] },
      { question: 'Describe how you would redesign a high-drop-off multi-step onboarding flow.', type: 'technical', difficulty: 'hard', expectedTopics: ['funnels', 'progressive disclosure', 'iteration'] },
    ],
    'Product Manager': [
      { question: 'How do you prioritize competing feature requests in a product roadmap?', type: 'technical', difficulty: 'easy', expectedTopics: ['RICE', 'impact/effort', 'strategy'] },
      { question: 'How do you define success metrics and guardrail KPIs for a new product launch?', type: 'technical', difficulty: 'medium', expectedTopics: ['North Star', 'activation', 'retention'] },
      { question: 'How do you synthesize qualitative customer feedback with quantitative usage analytics?', type: 'technical', difficulty: 'medium', expectedTopics: ['interviews', 'cohorts', 'triangulation'] },
      { question: 'How would you diagnose a sudden 15% drop in weekly active users?', type: 'technical', difficulty: 'hard', expectedTopics: ['segmentation', 'funnel', 'external factors'] },
      { question: 'Walk through writing a PRD that gives engineering autonomy while keeping outcomes crisp.', type: 'technical', difficulty: 'hard', expectedTopics: ['problem statement', 'scope', 'success criteria'] },
    ],
  };

  const behavioralBank = [
    { question: 'Tell me about a challenging bug or failure you owned. How did you diagnose it and what changed afterward?', type: 'behavioral', difficulty: 'medium', expectedTopics: ['STAR', 'root cause', 'prevention'] },
    { question: 'Describe a disagreement with a teammate or stakeholder over a technical or product decision. How did you resolve it?', type: 'behavioral', difficulty: 'medium', expectedTopics: ['empathy', 'data', 'alignment'] },
    { question: 'Tell me about a project where requirements changed mid-way. How did you adapt?', type: 'behavioral', difficulty: 'medium', expectedTopics: ['prioritization', 'communication', 'delivery'] },
    { question: 'Share an example of when you mentored someone or raised the quality bar for your team.', type: 'behavioral', difficulty: difficulty === 'easy' ? 'medium' : 'hard', expectedTopics: ['coaching', 'impact', 'standards'] },
    { question: 'Describe a time you had to make a high-stakes decision with incomplete information.', type: 'situational', difficulty: 'hard', expectedTopics: ['trade-offs', 'risk', 'iteration'] },
  ];

  const hrBank = [
    { question: 'Where do you want to grow over the next 2–3 years, and how does this role connect to that path?', type: 'hr', difficulty: 'easy', expectedTopics: ['motivation', 'growth', 'alignment'] },
    { question: 'How do you organize your week and communicate blockers when juggling multiple deadlines?', type: 'hr', difficulty: 'easy', expectedTopics: ['ownership', 'clarity', 'time management'] },
    { question: 'What kind of engineering or team culture brings out your best work?', type: 'hr', difficulty: 'easy', expectedTopics: ['collaboration', 'feedback', 'values'] },
  ];

  const roleTech = [...(techBank[role] || techBank['Full Stack Developer'])];
  if (resumeContext?.missingKeywords?.length > 0) {
    const safeMissing = resumeContext.missingKeywords
      .filter((kw) => typeof kw === 'string' && kw.trim().length > 0)
      .map((kw) => kw.trim().slice(0, 64));
    if (safeMissing.length > 0) {
      const gap = safeMissing.slice(0, 2).join(' and ');
      roleTech.unshift({
        question: `Your target job description emphasizes ${gap}. How have you worked with or approached learning these concepts in practice?`,
        type: 'technical',
        difficulty,
        expectedTopics: safeMissing.slice(0, 3),
      });
    }
  }

  let selected = [];
  if (focus === 'technical') {
    selected = [...roleTech.slice(0, Math.max(1, count - 1)), behavioralBank[0]];
  } else if (focus === 'behavioral') {
    const behCount = Math.max(1, Math.ceil(count * 0.7));
    selected = [...behavioralBank.slice(0, behCount), ...hrBank.slice(0, Math.max(0, count - behCount))];
  } else {
    // mixed
    const techCount = count <= 3 ? count - 1 : count - 2;
    selected = [
      ...roleTech.slice(0, techCount),
      behavioralBank[0],
      ...(count > 3 ? [hrBank[0]] : []),
    ];
  }

  // Pad cleanly if count exceeds bank slice
  const fallbackPool = [...roleTech, ...behavioralBank, ...hrBank];
  for (const item of fallbackPool) {
    if (selected.length >= count) break;
    if (!selected.some((s) => s.question === item.question)) {
      selected.push(item);
    }
  }

  return selected.slice(0, count).map((q) => {
    const effectiveDifficulty = isSenior && q.difficulty === 'easy' ? 'medium' : q.difficulty;
    return {
      ...q,
      question: String(q.question || '').slice(0, 2000),
      expectedTopics: Array.isArray(q.expectedTopics)
        ? q.expectedTopics
            .filter((t) => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 80))
        : [],
      difficulty: effectiveDifficulty,
      timeLimit: effectiveDifficulty === 'hard' ? 240 : effectiveDifficulty === 'medium' ? 180 : 120,
    };
  });
}
