const fs = require('fs');
const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis');
const { extractTextFromPDF } = require('../utils/pdfParser');
const { calculateATSScore } = require('../utils/atsScorer');
const { analyzeResumeWithAI, generateImprovedResume } = require('../utils/openai');

/**
 * @route   POST /api/resume/analyze
 * @desc    Upload resume PDF + JD, run full analysis
 */
exports.analyzeResume = async (req, res) => {
  try {
    const { jobDescription } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please upload a PDF resume' });
    }

    if (!jobDescription || jobDescription.trim().length < 20) {
      return res.status(400).json({ success: false, message: 'Please provide a valid job description (at least 20 characters)' });
    }

    // 1. Extract text from PDF
    const pdfBuffer = fs.readFileSync(req.file.path);
    const resumeText = await extractTextFromPDF(pdfBuffer);

    if (!resumeText || resumeText.trim().length < 50) {
      return res.status(400).json({ success: false, message: 'Could not extract enough text from the PDF. Please check the file.' });
    }

    // 2. Calculate ATS score (algorithmic)
    const atsResult = calculateATSScore(resumeText, jobDescription);

    // 3. AI-powered analysis
    let aiAnalysis = null;
    try {
      aiAnalysis = await analyzeResumeWithAI(resumeText, jobDescription);
    } catch (aiError) {
      console.error('AI analysis failed (will use algorithmic only):', aiError.message);
    }

    // 4. Merge AI suggestions with algorithmic suggestions
    const suggestions = [];
    if (aiAnalysis?.suggestions) {
      suggestions.push(...aiAnalysis.suggestions);
    }
    if (atsResult.missingKeywords.length > 0) {
      suggestions.push(`Add these missing keywords: ${atsResult.missingKeywords.slice(0, 8).join(', ')}`);
    }
    if (!atsResult.sectionAnalysis.hasSummary) {
      suggestions.push('Add a professional summary/objective section at the top of your resume');
    }
    if (!atsResult.sectionAnalysis.hasProjects) {
      suggestions.push('Add a Projects section to showcase hands-on experience');
    }
    if (atsResult.actionVerbsMissing.length > 0) {
      suggestions.push(`Use stronger action verbs like: ${atsResult.actionVerbsMissing.slice(0, 5).join(', ')}`);
    }

    // 5. Save analysis to DB
    const analysis = await ResumeAnalysis.create({
      userId: req.user._id,
      fileName: req.file.originalname,
      resumeText,
      jobDescription,
      atsScore: atsResult.atsScore,
      keywordScore: atsResult.keywordScore,
      formattingScore: atsResult.formattingScore,
      matchedKeywords: atsResult.matchedKeywords,
      missingKeywords: atsResult.missingKeywords,
      suggestions: [...new Set(suggestions)],
      aiAnalysis: aiAnalysis ? JSON.stringify(aiAnalysis) : '',
      sectionAnalysis: atsResult.sectionAnalysis,
      actionVerbsUsed: atsResult.actionVerbsUsed,
      actionVerbsMissing: atsResult.actionVerbsMissing,
    });

    // 6. Clean up uploaded file
    try {
      fs.unlinkSync(req.file.path);
    } catch {}

    res.status(201).json({
      success: true,
      data: {
        id: analysis._id,
        fileName: analysis.fileName,
        atsScore: analysis.atsScore,
        keywordScore: analysis.keywordScore,
        formattingScore: analysis.formattingScore,
        matchedKeywords: analysis.matchedKeywords,
        missingKeywords: analysis.missingKeywords,
        suggestions: analysis.suggestions,
        sectionAnalysis: analysis.sectionAnalysis,
        actionVerbsUsed: analysis.actionVerbsUsed,
        actionVerbsMissing: analysis.actionVerbsMissing,
        aiAnalysis: aiAnalysis || null,
        createdAt: analysis.createdAt,
      },
    });
  } catch (error) {
    console.error('Resume analysis error:', error);
    res.status(500).json({ success: false, message: 'Analysis failed', error: error.message });
  }
};

/**
 * @route   GET /api/resume/history
 * @desc    Get user's resume analysis history
 */
exports.getHistory = async (req, res) => {
  try {
    const analyses = await ResumeAnalysis.find({ userId: req.user._id })
      .select('fileName atsScore keywordScore formattingScore createdAt')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({ success: true, data: analyses });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   GET /api/resume/:id
 * @desc    Get specific resume analysis
 */
exports.getAnalysis = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid analysis ID' });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!analysis) {
      return res.status(404).json({ success: false, message: 'Analysis not found' });
    }

    const data = analysis.toObject();
    if (data.aiAnalysis) {
      try {
        data.aiAnalysis = JSON.parse(data.aiAnalysis);
      } catch {}
    }

    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   DELETE /api/resume/:id
 * @desc    Delete a resume analysis
 */
exports.deleteAnalysis = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid analysis ID' });
    }

    const analysis = await ResumeAnalysis.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!analysis) {
      return res.status(404).json({ success: false, message: 'Analysis not found' });
    }

    res.json({ success: true, message: 'Analysis deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   POST /api/resume/improve
 * @desc    Generate AI-improved resume content
 */
exports.improveResume = async (req, res) => {
  try {
    const { analysisId } = req.body;

    if (!analysisId || !mongoose.Types.ObjectId.isValid(analysisId)) {
      return res.status(400).json({ success: false, message: 'Valid analysis ID is required' });
    }

    const analysis = await ResumeAnalysis.findOne({
      _id: analysisId,
      userId: req.user._id,
    });

    if (!analysis) {
      return res.status(404).json({ success: false, message: 'Analysis not found' });
    }

    let improved;
    try {
      improved = await generateImprovedResume(analysis.resumeText, analysis.jobDescription);
    } catch (aiError) {
      console.error('AI improve failed, using fallback:', aiError.message);
      // Build fallback from existing analysis data
      const missingKw = analysis.missingKeywords || [];
      const matchedKw = analysis.matchedKeywords || [];
      const suggestions = analysis.suggestions || [];
      const section = analysis.sectionAnalysis || {};

      const summaryParts = [];
      if (matchedKw.length > 0) {
        summaryParts.push(`Skilled professional with expertise in ${matchedKw.slice(0, 5).join(', ')}.`);
      }
      if (missingKw.length > 0) {
        summaryParts.push(`Seeking to leverage experience in ${missingKw.slice(0, 4).join(', ')} to deliver impactful results.`);
      }
      summaryParts.push('Proven ability to drive projects from conception to completion with a focus on quality and efficiency.');

      const bulletPoints = suggestions.slice(0, 5).map((s) => ({
        original: 'Current resume content',
        improved: s,
      }));

      const additionalSections = [];
      if (!section.hasSummary) additionalSections.push('Professional Summary');
      if (!section.hasProjects) additionalSections.push('Projects');
      if (!section.hasCertifications) additionalSections.push('Certifications');

      improved = {
        improvedSummary: summaryParts.join(' '),
        improvedBulletPoints: bulletPoints,
        suggestedSkillsSection: [...matchedKw.slice(0, 5), ...missingKw.slice(0, 5)],
        additionalSections,
        overallTips: `Focus on incorporating these missing keywords: ${missingKw.slice(0, 6).join(', ')}. Use strong action verbs and quantify your achievements where possible.`,
      };
    }

    res.json({ success: true, data: improved });
  } catch (error) {
    console.error('Improve resume error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate improved resume', error: error.message });
  }
};
