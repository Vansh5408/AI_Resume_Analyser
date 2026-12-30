const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const User = require('../models/User');
const { extractTextFromPDF } = require('../utils/pdfParser');
const { calculateATSScore } = require('../utils/atsScorer');
const {
  isAiConfigured,
  analyzeResumeWithAI,
  generateImprovedResume,
  generateCoverLetter,
} = require('../utils/openai');
const {
  COVER_LETTER_TONES,
  isNonEmptyString,
  isValidObjectId,
  escapeRegex,
  sanitizeFilename,
  sanitizeOriginalFilename,
  sanitizeSingleLine,
  redactSensitiveText,
  consumeAiQuota,
  createRequestAbortController,
  parsePagination,
} = require('../utils/constants');

const IMPROVE_LEASE_MS = 90 * 1000;

function escapeMarkdownText(value) {
  return String(value ?? '')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

function parseLegacyAiAnalysis(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') {
    return Array.isArray(raw) ? null : raw;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return { overallAssessment: raw };
    }
  }
  return null;
}

function serializeAnalysis(doc, { includeText = false } = {}) {
  const id = doc._id.toString();
  const payload = {
    _id: id,
    id,
    fileName: doc.fileName,
    atsScore: doc.atsScore ?? 0,
    keywordScore: doc.keywordScore ?? 0,
    formattingScore: doc.formattingScore ?? 0,
    sectionScore: doc.sectionScore ?? 0,
    actionVerbScore: doc.actionVerbScore ?? 0,
    lengthDensityScore: doc.lengthDensityScore ?? 0,
    sectionAnalysis: {
      hasContact: Boolean(doc.sectionAnalysis?.hasContact),
      hasSummary: Boolean(doc.sectionAnalysis?.hasSummary),
      hasExperience: Boolean(doc.sectionAnalysis?.hasExperience),
      hasEducation: Boolean(doc.sectionAnalysis?.hasEducation),
      hasSkills: Boolean(doc.sectionAnalysis?.hasSkills),
      hasProjects: Boolean(doc.sectionAnalysis?.hasProjects),
      hasCertifications: Boolean(doc.sectionAnalysis?.hasCertifications),
    },
    matchedKeywords: doc.matchedKeywords || [],
    missingKeywords: doc.missingKeywords || [],
    actionVerbsUsed: doc.actionVerbsUsed || [],
    actionVerbsMissing: doc.actionVerbsMissing || [],
    wordCount: doc.wordCount ?? 0,
    bulletCount: doc.bulletCount ?? 0,
    hasMetrics: Boolean(doc.hasMetrics),
    suggestions: doc.suggestions || [],
    aiAnalysis: parseLegacyAiAnalysis(doc.aiAnalysis),
    improvedVersion: doc.improvedVersion?.generatedAt ? doc.improvedVersion : null,
    coverLetters: (doc.coverLetters || [])
      .slice()
      .reverse()
      .sort((a, b) => {
        const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      })
      .map((cl) => ({
        _id: cl._id ? cl._id.toString() : undefined,
        id: cl._id ? cl._id.toString() : undefined,
        companyName: cl.companyName,
        hiringManager: cl.hiringManager || '',
        tone: cl.tone,
        subjectLine: cl.subjectLine || '',
        content: cl.content,
        aiPowered: Boolean(cl.aiPowered),
        usedFallback: Boolean(cl.usedFallback),
        createdAt: cl.createdAt,
      })),
    aiPowered: Boolean(doc.aiPowered),
    usedFallback: Boolean(doc.usedFallback),
    createdAt: doc.createdAt,
  };

  if (includeText) {
    payload.resumeText = doc.resumeText || '';
    payload.jobDescription = doc.jobDescription || '';
  }

  return payload;
}

function buildFallbackImprovedResume(analysis) {
  const missingKw = analysis.missingKeywords || [];
  const matchedKw = analysis.matchedKeywords || [];
  const section = analysis.sectionAnalysis || {};

  const summaryParts = [];
  if (matchedKw.length > 0) {
    summaryParts.push(
      `Results-oriented professional with hands-on experience in ${matchedKw.slice(0, 5).join(', ')}.`
    );
  } else {
    summaryParts.push('Results-oriented professional focused on delivering reliable, high-impact work.');
  }
  if (missingKw.length > 0) {
    summaryParts.push(
      `Targeting roles utilizing ${missingKw.slice(0, 4).join(', ')} to solve complex business problems.`
    );
  }
  summaryParts.push(
    'Track record of shipping measurable outcomes through clear communication and structured execution.'
  );

  // Pull actual bullet-like lines from the resume to suggest targeted rewrites
  const lines = String(analysis.resumeText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-•*►▪◦●–—]\s+/.test(l) || (l.length >= 40 && l.length <= 180));
  const verbs =
    Array.isArray(analysis.actionVerbsMissing) && analysis.actionVerbsMissing.length > 0
      ? analysis.actionVerbsMissing
      : ['Delivered', 'Engineered', 'Optimized', 'Streamlined'];

  const improvedBulletPoints = lines.slice(0, 4).map((line, idx) => {
    const clean = line.replace(/^[-•*►▪◦●–—]\s+/, '');
    const verb = verbs[idx % verbs.length];
    const capVerb = verb.charAt(0).toUpperCase() + verb.slice(1);
    const shouldLowercaseStart = clean.length >= 2 && /[a-z]/.test(clean.charAt(1));
    const formattedClean = shouldLowercaseStart
      ? clean.charAt(0).toLowerCase() + clean.slice(1)
      : clean;
    const kwHint = missingKw[idx] ? ` leveraging ${missingKw[idx]}` : '';
    return {
      original: clean,
      improved: `${capVerb} ${formattedClean}${kwHint}, achieving [X%] measurable improvement.`,
    };
  });

  if (improvedBulletPoints.length === 0) {
    improvedBulletPoints.push(
      ...(analysis.suggestions || []).slice(0, 3).map((s) => ({
        original: 'Add quantified experience bullets',
        improved: s,
      }))
    );
  }

  const additionalSections = [];
  if (!section.hasSummary) additionalSections.push('Professional Summary');
  if (!section.hasSkills) additionalSections.push('Technical Skills');
  if (!section.hasProjects) additionalSections.push('Projects');
  if (!section.hasCertifications) additionalSections.push('Certifications');

  return {
    improvedSummary: summaryParts.join(' '),
    improvedBulletPoints,
    suggestedSkillsSection: [...new Set([...matchedKw.slice(0, 6), ...missingKw.slice(0, 6)])],
    additionalSections,
    overallTips: missingKw.length
      ? `Incorporate missing terms naturally where truthful: ${missingKw.slice(0, 6).join(', ')}. Replace passive phrasing with strong action verbs and quantify results.`
      : 'Tighten bullet phrasing with strong action verbs and add concrete metrics (%, revenue, latency, or user scale).',
  };
}

function buildFallbackCoverLetter({ analysis, companyName, hiringManager, tone, candidateName }) {
  const matched = (analysis.matchedKeywords || []).slice(0, 5);
  const greeting = hiringManager ? `Dear ${hiringManager},` : `Dear ${companyName} Hiring Team,`;
  const skillPhrase = matched.length > 0 ? matched.join(', ') : 'the core requirements of this role';
  const signOffName = candidateName || 'Candidate';

  let body;
  if (tone === 'concise') {
    body = `${greeting}\n\nI am writing to express my interest in joining ${companyName}. My background aligns closely with your needs, particularly across ${skillPhrase}.\n\nIn my recent work, I focused on delivering maintainable, high-quality solutions and collaborating closely across teams to ship measurable outcomes. I would welcome the chance to bring that discipline to ${companyName}.\n\nThank you for your consideration. I look forward to speaking with you.\n\nSincerely,\n${signOffName}`;
  } else if (tone === 'enthusiastic') {
    body = `${greeting}\n\nI am excited to apply for this opportunity at ${companyName}! After reviewing the role requirements, I was energized by how strongly my experience in ${skillPhrase} connects with what your team is building.\n\nThroughout my career, I have enjoyed turning challenging requirements into practical, high-impact results. I am eager to keep growing, contribute quickly, and collaborate with the talented people at ${companyName} to deliver meaningful value for your users.\n\nI would love the opportunity to discuss how my background and energy can support your upcoming goals. Thank you for your time and consideration!\n\nWarm regards,\n${signOffName}`;
  } else {
    body = `${greeting}\n\nI am writing to apply for the position advertised by ${companyName}. My background directly supports the priorities outlined in your job description, particularly in ${skillPhrase}.\n\nAcross my previous roles and projects, I have consistently prioritized clear execution, reliable technical quality, and collaborative problem-solving. Reviewing your role requirements highlighted clear alignment between the capabilities I bring and the outcomes your team seeks to achieve.\n\nI would appreciate the opportunity to discuss how my experience can contribute to ${companyName}. Thank you for your time and consideration.\n\nSincerely,\n${signOffName}`;
  }

  const subjectLine = sanitizeSingleLine(
    `Application for Open Role at ${companyName} — ${signOffName}`,
    200
  );

  return {
    subjectLine,
    content: body,
  };
}

/**
 * @route   POST /api/resume/analyze
 * @desc    Upload PDF resume (in-memory buffer) + JD, run ATS + optional AI analysis
 */
exports.analyzeResume = async (req, res, next) => {
  try {
    const jobDescription = req.body?.jobDescription;

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a PDF resume',
        code: 'MISSING_FILE',
      });
    }

    if (!isNonEmptyString(jobDescription) || jobDescription.trim().length < 20) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid job description (at least 20 characters)',
        code: 'VALIDATION_ERROR',
      });
    }

    const trimmedJD = jobDescription.trim();
    if (trimmedJD.length > 15000) {
      return res.status(400).json({
        success: false,
        message: 'Job description must be at most 15,000 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    let resumeText;
    try {
      resumeText = await extractTextFromPDF(req.file.buffer);
    } catch (pdfError) {
      if (pdfError?.code === 'PDF_BUSY' || pdfError?.statusCode === 503 || pdfError?.status === 503) {
        return res.status(503).json({
          success: false,
          message: pdfError.message || 'PDF parser is busy right now. Please try again shortly.',
          code: 'PDF_BUSY',
        });
      }
      throw pdfError;
    }
    const trimmedResumeText = typeof resumeText === 'string' ? resumeText.trim() : '';
    if (!trimmedResumeText || trimmedResumeText.length < 50) {
      return res.status(400).json({
        success: false,
        message:
          'Could not extract enough text from this PDF. Scanned or image-only PDFs are not currently supported.',
        code: 'INSUFFICIENT_PDF_TEXT',
      });
    }

    const cappedResumeText = trimmedResumeText.slice(0, 95000);
    const atsResult = calculateATSScore(cappedResumeText, trimmedJD);

    let aiAnalysis = null;
    let aiPowered = false;
    let usedFallback = false;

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

    const { controller: abortController, cleanup: cleanupAbort } = createRequestAbortController(res);
    try {
      aiAnalysis = await analyzeResumeWithAI(cappedResumeText, trimmedJD, {
        userId: req.user._id,
        signal: abortController.signal,
      });
      aiPowered = true;
    } catch (aiError) {
      if (abortController.signal.aborted) {
        return undefined;
      }
      usedFallback = true;
      console.warn(
        'AI resume analysis unavailable (using algorithmic scoring):',
        redactSensitiveText(aiError?.message)
      );
    } finally {
      cleanupAbort();
    }

    const suggestions = [];
    if (aiAnalysis?.suggestions?.length) {
      suggestions.push(...aiAnalysis.suggestions);
    }
    suggestions.push(...atsResult.suggestions);

    const analysis = await ResumeAnalysis.create({
      userId: req.user._id,
      fileName: sanitizeOriginalFilename(req.file.originalname),
      resumeText: cappedResumeText,
      jobDescription: trimmedJD,
      atsScore: atsResult.atsScore,
      keywordScore: atsResult.keywordScore,
      formattingScore: atsResult.formattingScore,
      sectionScore: atsResult.sectionScore,
      actionVerbScore: atsResult.actionVerbScore,
      lengthDensityScore: atsResult.lengthDensityScore,
      wordCount: atsResult.wordCount,
      bulletCount: atsResult.bulletCount,
      hasMetrics: atsResult.hasMetrics,
      matchedKeywords: atsResult.matchedKeywords,
      missingKeywords: atsResult.missingKeywords,
      suggestions: [...new Set(suggestions)].slice(0, 20),
      aiAnalysis,
      aiPowered,
      usedFallback,
      sectionAnalysis: atsResult.sectionAnalysis,
      actionVerbsUsed: atsResult.actionVerbsUsed,
      actionVerbsMissing: atsResult.actionVerbsMissing,
    });

    return res.status(201).json({
      success: true,
      data: serializeAnalysis(analysis),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/resume/history
 * @desc    Paginated, searchable, score-filterable resume analysis history
 */
exports.getHistory = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 50);
    const filter = { userId: new mongoose.Types.ObjectId(req.user._id) };

    if (typeof req.query.q === 'string' && req.query.q.trim().length > 0) {
      const safeQuery = escapeRegex(req.query.q.trim().slice(0, 100));
      filter.fileName = { $regex: safeQuery, $options: 'i' };
    }

    if (typeof req.query.minScore === 'string' && req.query.minScore.trim() !== '') {
      const minScore = Number(req.query.minScore.trim());
      if (Number.isFinite(minScore)) {
        filter.atsScore = { ...(filter.atsScore || {}), $gte: Math.max(0, Math.min(100, minScore)) };
      }
    }
    if (typeof req.query.maxScore === 'string' && req.query.maxScore.trim() !== '') {
      const maxScore = Number(req.query.maxScore.trim());
      if (Number.isFinite(maxScore)) {
        filter.atsScore = { ...(filter.atsScore || {}), $lte: Math.max(0, Math.min(100, maxScore)) };
      }
    }

    const [rows, total] = await Promise.all([
      ResumeAnalysis.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $project: {
            fileName: 1,
            atsScore: { $ifNull: ['$atsScore', 0] },
            keywordScore: { $ifNull: ['$keywordScore', 0] },
            formattingScore: { $ifNull: ['$formattingScore', 0] },
            matchedCount: {
              $cond: [{ $isArray: '$matchedKeywords' }, { $size: '$matchedKeywords' }, 0],
            },
            missingCount: {
              $cond: [{ $isArray: '$missingKeywords' }, { $size: '$missingKeywords' }, 0],
            },
            coverLetterCount: {
              $cond: [{ $isArray: '$coverLetters' }, { $size: '$coverLetters' }, 0],
            },
            hasImprovedVersion: {
              $ne: [{ $ifNull: ['$improvedVersion.generatedAt', null] }, null],
            },
            aiPowered: { $ifNull: ['$aiPowered', false] },
            usedFallback: { $ifNull: ['$usedFallback', false] },
            createdAt: 1,
          },
        },
      ]),
      ResumeAnalysis.countDocuments(filter),
    ]);

    const data = rows.map((row) => {
      const id = row._id.toString();
      return {
        _id: id,
        id,
        fileName: row.fileName,
        atsScore: row.atsScore ?? 0,
        keywordScore: row.keywordScore ?? 0,
        formattingScore: row.formattingScore ?? 0,
        matchedKeywordsCount: row.matchedCount ?? 0,
        missingKeywordsCount: row.missingCount ?? 0,
        hasImprovedVersion: Boolean(row.hasImprovedVersion),
        coverLetterCount: row.coverLetterCount ?? 0,
        aiPowered: Boolean(row.aiPowered),
        usedFallback: Boolean(row.usedFallback),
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
 * @route   GET /api/resume/:id
 * @desc    Get specific resume analysis with full text & saved enhancements
 */
exports.getAnalysis = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid analysis ID',
        code: 'INVALID_ID',
      });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: req.params.id,
      userId: req.user._id,
    }).lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    return res.json({
      success: true,
      data: serializeAnalysis(analysis, { includeText: true }),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   DELETE /api/resume/:id
 * @desc    Delete a resume analysis
 */
exports.deleteAnalysis = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid analysis ID',
        code: 'INVALID_ID',
      });
    }

    const analysis = await ResumeAnalysis.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    return res.json({
      success: true,
      message: 'Analysis deleted successfully',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   POST /api/resume/improve
 * @desc    Generate (or return cached) AI-improved resume content and persist it
 */
exports.improveResume = async (req, res, next) => {
  try {
    const { analysisId, regenerate = false } = req.body || {};

    if (!isValidObjectId(analysisId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid analysis ID is required',
        code: 'INVALID_ID',
      });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: analysisId,
      userId: req.user._id,
    })
      .select(
        'resumeText jobDescription missingKeywords matchedKeywords sectionAnalysis actionVerbsMissing suggestions improvedVersion'
      )
      .lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    if (regenerate !== true && analysis.improvedVersion?.generatedAt) {
      const iv = analysis.improvedVersion.toObject
        ? analysis.improvedVersion.toObject()
        : analysis.improvedVersion;
      return res.json({
        success: true,
        data: {
          improvedSummary: iv.improvedSummary || '',
          improvedBulletPoints: iv.improvedBulletPoints || [],
          suggestedSkillsSection: iv.suggestedSkillsSection || [],
          additionalSections: iv.additionalSections || [],
          overallTips: iv.overallTips || '',
          generatedAt: iv.generatedAt,
          aiPowered: Boolean(iv.aiPowered),
          usedFallback: Boolean(iv.usedFallback),
          cached: true,
        },
      });
    }

    const now = new Date();
    const staleBefore = new Date(now.getTime() - IMPROVE_LEASE_MS);
    const claimed = await ResumeAnalysis.findOneAndUpdate(
      {
        _id: analysis._id,
        userId: req.user._id,
        $or: [
          { improvingAt: null },
          { improvingAt: { $exists: false } },
          { improvingAt: { $lte: staleBefore } },
        ],
      },
      { $set: { improvingAt: now } },
      { new: true, projection: { _id: 1 } }
    ).lean();

    if (!claimed) {
      return res.status(409).json({
        success: false,
        message: 'An improvement request is already in progress for this analysis. Please wait.',
        code: 'IMPROVEMENT_IN_PROGRESS',
      });
    }

    let leaseCleared = false;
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

      let improved;
      let aiPowered = false;
      let usedFallback = false;

      const { controller: abortController, cleanup: cleanupAbort } = createRequestAbortController(res);
      try {
        improved = await generateImprovedResume(analysis.resumeText, analysis.jobDescription, {
          userId: req.user._id,
          signal: abortController.signal,
        });
        aiPowered = true;
      } catch (aiError) {
        if (abortController.signal.aborted) {
          return undefined;
        }
        usedFallback = true;
        console.warn(
          'AI improve unavailable (using rule-based fallback):',
          redactSensitiveText(aiError?.message)
        );
        improved = buildFallbackImprovedResume(analysis);
      } finally {
        cleanupAbort();
      }

      const savedVersion = {
        improvedSummary: improved.improvedSummary || '',
        improvedBulletPoints: improved.improvedBulletPoints || [],
        suggestedSkillsSection: improved.suggestedSkillsSection || [],
        additionalSections: improved.additionalSections || [],
        overallTips: improved.overallTips || '',
        generatedAt: new Date(),
        aiPowered,
        usedFallback,
      };

      const updated = await ResumeAnalysis.findOneAndUpdate(
        { _id: analysis._id, userId: req.user._id, improvingAt: now },
        { $set: { improvedVersion: savedVersion, improvingAt: null } },
        { new: true, runValidators: true }
      )
        .select('_id')
        .lean();

      if (!updated) {
        const exists = await ResumeAnalysis.findOne({ _id: analysis._id, userId: req.user._id })
          .select('_id')
          .lean();
        if (!exists) {
          return res.status(404).json({
            success: false,
            message: 'Analysis not found',
            code: 'NOT_FOUND',
          });
        }
        return res.status(409).json({
          success: false,
          message: 'Improvement lease expired while processing. Please retry.',
          code: 'CONFLICT',
        });
      }

      leaseCleared = true;
      return res.json({
        success: true,
        data: {
          ...savedVersion,
          cached: false,
        },
      });
    } finally {
      if (!leaseCleared) {
        await ResumeAnalysis.updateOne(
          { _id: analysis._id, userId: req.user._id, improvingAt: now },
          { $set: { improvingAt: null } }
        ).catch(() => {});
      }
    }
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   POST /api/resume/:id/rescore
 * @desc    Re-score edited resume text against stored job description and show delta
 */
exports.rescoreResume = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid analysis ID',
        code: 'INVALID_ID',
      });
    }

    const resumeText = req.body?.resumeText;
    if (!isNonEmptyString(resumeText) || resumeText.trim().length < 50) {
      return res.status(400).json({
        success: false,
        message: 'Please provide at least 50 characters of resume text to re-score',
        code: 'VALIDATION_ERROR',
      });
    }
    if (resumeText.length > 95000) {
      return res.status(400).json({
        success: false,
        message: 'Resume text must be at most 95,000 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: req.params.id,
      userId: req.user._id,
    })
      .select('atsScore jobDescription matchedKeywords')
      .lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    const rescored = calculateATSScore(resumeText.trim(), analysis.jobDescription);
    const originalMatchedSet = new Set((analysis.matchedKeywords || []).map((k) => k.toLowerCase()));
    const newlyMatchedKeywords = rescored.matchedKeywords.filter(
      (k) => !originalMatchedSet.has(k.toLowerCase())
    );

    const originalScore = analysis.atsScore ?? 0;
    const newScore = rescored.atsScore;

    return res.json({
      success: true,
      data: {
        originalScore,
        newScore,
        delta: newScore - originalScore,
        breakdown: {
          keywordScore: rescored.keywordScore,
          formattingScore: rescored.formattingScore,
          sectionScore: rescored.sectionScore,
          actionVerbScore: rescored.actionVerbScore,
          lengthDensityScore: rescored.lengthDensityScore,
        },
        matchedKeywords: rescored.matchedKeywords,
        missingKeywords: rescored.missingKeywords,
        newlyMatchedKeywords,
        suggestions: rescored.suggestions,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   POST /api/resume/:id/cover-letter
 * @desc    Generate and persist a tailored cover letter (capped at last 10)
 */
exports.generateCoverLetterHandler = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid analysis ID',
        code: 'INVALID_ID',
      });
    }

    const { companyName, hiringManager = '', tone = 'professional' } = req.body || {};

    if (!isNonEmptyString(companyName) || companyName.trim().length > 120) {
      return res.status(400).json({
        success: false,
        message: 'Company name is required (max 120 characters)',
        code: 'VALIDATION_ERROR',
      });
    }

    if (typeof hiringManager !== 'string' || hiringManager.trim().length > 120) {
      return res.status(400).json({
        success: false,
        message: 'Hiring manager name must be at most 120 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    if (typeof tone !== 'string' || !COVER_LETTER_TONES.includes(tone)) {
      return res.status(400).json({
        success: false,
        message: `Tone must be one of: ${COVER_LETTER_TONES.join(', ')}`,
        code: 'VALIDATION_ERROR',
      });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: req.params.id,
      userId: req.user._id,
    })
      .select('resumeText jobDescription matchedKeywords')
      .lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    const cleanCompany = sanitizeSingleLine(companyName, 120);
    const cleanManager = sanitizeSingleLine(hiringManager, 120);
    const cleanCandidate = sanitizeSingleLine(req.user.name, 80);

    if (!cleanCompany) {
      return res.status(400).json({
        success: false,
        message: 'Company name is required (max 120 characters)',
        code: 'VALIDATION_ERROR',
      });
    }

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

    let letter;
    let aiPowered = false;
    let usedFallback = false;

    const { controller: abortController, cleanup: cleanupAbort } = createRequestAbortController(res);
    try {
      letter = await generateCoverLetter({
        resumeText: analysis.resumeText,
        jobDescription: analysis.jobDescription,
        companyName: cleanCompany,
        hiringManager: cleanManager,
        tone,
        candidateName: cleanCandidate,
        userId: req.user._id,
        signal: abortController.signal,
      });
      if (!letter.content) {
        throw new Error('Empty cover letter generated');
      }
      aiPowered = true;
    } catch (aiError) {
      if (abortController.signal.aborted) {
        return undefined;
      }
      usedFallback = true;
      console.warn(
        'AI cover letter unavailable (using template fallback):',
        redactSensitiveText(aiError?.message)
      );
      letter = buildFallbackCoverLetter({
        analysis,
        companyName: cleanCompany,
        hiringManager: cleanManager,
        tone,
        candidateName: cleanCandidate,
      });
    } finally {
      cleanupAbort();
    }

    const newLetter = {
      companyName: cleanCompany,
      hiringManager: cleanManager,
      tone,
      subjectLine: sanitizeSingleLine(letter.subjectLine, 200),
      content: letter.content,
      aiPowered,
      usedFallback,
      createdAt: new Date(),
    };

    // Atomically push and cap stored cover letters to the most recent 10 per analysis
    const updated = await ResumeAnalysis.findOneAndUpdate(
      { _id: analysis._id, userId: req.user._id },
      {
        $push: {
          coverLetters: {
            $each: [newLetter],
            $slice: -10,
          },
        },
      },
      {
        new: true,
        runValidators: true,
        projection: { coverLetters: { $slice: -1 } },
      }
    ).lean();

    if (!updated || !Array.isArray(updated.coverLetters) || updated.coverLetters.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    const saved = updated.coverLetters[updated.coverLetters.length - 1];

    return res.status(201).json({
      success: true,
      data: {
        _id: saved._id.toString(),
        id: saved._id.toString(),
        companyName: saved.companyName,
        hiringManager: saved.hiringManager,
        tone: saved.tone,
        subjectLine: saved.subjectLine,
        content: saved.content,
        aiPowered: saved.aiPowered,
        usedFallback: saved.usedFallback,
        createdAt: saved.createdAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/resume/:id/export?format=md|json
 * @desc    Download analysis report as Markdown or JSON
 */
exports.exportAnalysis = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid analysis ID',
        code: 'INVALID_ID',
      });
    }

    const rawFormat = req.query.format === undefined ? 'md' : req.query.format;
    const allowedFormats = ['md', 'markdown', 'txt', 'json'];
    const normalizedFormat = typeof rawFormat === 'string' ? rawFormat.trim().toLowerCase() : '';
    if (!allowedFormats.includes(normalizedFormat)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported export format. Allowed formats: md, markdown, txt, json',
        code: 'VALIDATION_ERROR',
      });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: req.params.id,
      userId: req.user._id,
    })
      .select('-resumeText -jobDescription')
      .lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: 'Analysis not found',
        code: 'NOT_FOUND',
      });
    }

    const data = serializeAnalysis(analysis, { includeText: false });
    const baseName = sanitizeFilename(data.fileName, 'resume-analysis');

    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (normalizedFormat === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}-ats-report.json"`);
      return res.send(JSON.stringify(data, null, 2));
    }

    const sectionsList = Object.entries(data.sectionAnalysis)
      .map(([key, ok]) => `- ${ok ? '[x]' : '[ ]'} ${key.replace(/^has/, '')}`)
      .join('\n');

    const createdDate = data.createdAt ? new Date(data.createdAt) : null;
    const formattedDate =
      createdDate && !Number.isNaN(createdDate.getTime())
        ? createdDate.toISOString()
        : 'N/A';

    const isPlainText = normalizedFormat === 'txt';
    const formatMeta = (val, maxLen) => {
      const single = sanitizeSingleLine(String(val ?? ''), maxLen);
      return isPlainText ? single : escapeMarkdownText(single);
    };
    const formatProse = (val) => (isPlainText ? String(val ?? '') : escapeMarkdownText(val));

    const matchedText = data.matchedKeywords.length
      ? data.matchedKeywords.map((kw) => formatMeta(kw, 100)).join(', ')
      : '_None_';
    const missingText = data.missingKeywords.length
      ? data.missingKeywords.map((kw) => formatMeta(kw, 100)).join(', ')
      : '_None_';
    const suggestionLines = data.suggestions.length
      ? data.suggestions.map((s) => `- ${formatMeta(s, 500)}`)
      : ['_None_'];

    const markdownLines = [
      `# ATS Resume Analysis Report`,
      ``,
      `- **File:** ${formatMeta(data.fileName, 180)}`,
      `- **Date:** ${formattedDate}`,
      `- **Mode:** ${data.aiPowered ? 'Live AI + Algorithmic' : 'Algorithmic Scoring (Fallback)'}`,
      ``,
      `## Scores`,
      `- **Overall ATS Score:** ${data.atsScore}%`,
      `- **Keyword Match (40%):** ${data.keywordScore}%`,
      `- **Section Structure (20%):** ${data.sectionScore}%`,
      `- **Action Verbs (15%):** ${data.actionVerbScore}%`,
      `- **Formatting (15%):** ${data.formattingScore}%`,
      `- **Length & Density (10%):** ${data.lengthDensityScore}%`,
      `- **Stats:** ${data.wordCount} words | ${data.bulletCount} bullets | Metrics detected: ${data.hasMetrics ? 'Yes' : 'No'}`,
      ``,
      `## Section Checklist`,
      sectionsList,
      ``,
      `## Matched Keywords (${data.matchedKeywords.length})`,
      matchedText,
      ``,
      `## Missing Keywords (${data.missingKeywords.length})`,
      missingText,
      ``,
      `## Actionable Suggestions`,
      ...suggestionLines,
    ];

    if (data.aiAnalysis?.overallAssessment) {
      markdownLines.push(
        ``,
        `## AI Overall Assessment`,
        formatProse(data.aiAnalysis.overallAssessment)
      );
    }

    if (data.improvedVersion?.improvedSummary) {
      markdownLines.push(
        ``,
        `## Improved Professional Summary`,
        formatProse(data.improvedVersion.improvedSummary)
      );
    }

    if (normalizedFormat === 'txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}-ats-report.txt"`);
    } else {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}-ats-report.md"`);
    }
    return res.send(markdownLines.join('\n') + '\n');
  } catch (error) {
    return next(error);
  }
};
