const mongoose = require('mongoose');
const Interview = require('../models/Interview');
const { generateInterviewQuestions, evaluateAnswer } = require('../utils/openai');

/**
 * @route   POST /api/interview/start
 * @desc    Start a new interview session — AI generates questions
 */
exports.startInterview = async (req, res) => {
  try {
    const { role, experienceLevel } = req.body;

    if (!role || !experienceLevel) {
      return res.status(400).json({ success: false, message: 'Role and experience level are required' });
    }

    // Generate questions using AI
    let questions;
    try {
      questions = await generateInterviewQuestions(role, experienceLevel, 5);
    } catch (aiError) {
      console.error('AI question generation failed, using fallback:', aiError.message);
      questions = getFallbackQuestions(role, experienceLevel);
    }

    if (!questions || questions.length === 0) {
      questions = getFallbackQuestions(role, experienceLevel);
    }

    // Create interview session
    const interview = await Interview.create({
      userId: req.user._id,
      role,
      experienceLevel,
      questions: questions.map((q) => ({
        question: q.question,
        type: q.type || 'technical',
        difficulty: q.difficulty || 'medium',
      })),
      status: 'in-progress',
    });

    res.status(201).json({
      success: true,
      data: {
        id: interview._id,
        role: interview.role,
        experienceLevel: interview.experienceLevel,
        questions: interview.questions.map((q) => ({
          id: q._id,
          question: q.question,
          type: q.type,
          difficulty: q.difficulty,
        })),
        status: interview.status,
      },
    });
  } catch (error) {
    console.error('Start interview error:', error);
    res.status(500).json({ success: false, message: 'Failed to start interview', error: error.message });
  }
};

/**
 * @route   POST /api/interview/evaluate
 * @desc    Evaluate a single answer
 */
exports.evaluateInterviewAnswer = async (req, res) => {
  try {
    const { interviewId, questionId, answer, timeSpent } = req.body;

    if (!interviewId || !questionId || !answer) {
      return res.status(400).json({ success: false, message: 'Interview ID, question ID, and answer are required' });
    }

    const interview = await Interview.findOne({
      _id: interviewId,
      userId: req.user._id,
    });

    if (!interview) {
      return res.status(404).json({ success: false, message: 'Interview not found' });
    }

    // Find the question
    const question = interview.questions.id(questionId);
    if (!question) {
      return res.status(404).json({ success: false, message: 'Question not found' });
    }

    // Evaluate with AI
    let evaluation;
    try {
      evaluation = await evaluateAnswer(
        question.question,
        answer,
        interview.role,
        interview.experienceLevel
      );
    } catch (aiError) {
      console.error('AI evaluation failed, using basic scoring:', aiError.message);
      evaluation = {
        score: 5,
        accuracy: 5,
        clarity: 5,
        confidence: 5,
        completeness: 5,
        feedback: 'Unable to perform AI evaluation at this time. Your answer has been recorded.',
        idealAnswerPoints: [],
        improvementTips: [],
      };
    }

    // Update question with answer and evaluation
    question.answer = answer;
    question.timeSpent = timeSpent || 0;
    question.score = evaluation.score || 5;
    question.feedback = evaluation.feedback || '';
    question.evaluation = {
      accuracy: evaluation.accuracy || 5,
      clarity: evaluation.clarity || 5,
      confidence: evaluation.confidence || 5,
      completeness: evaluation.completeness || 5,
    };

    // Check if all questions answered
    const allAnswered = interview.questions.every((q) => q.answer && q.answer.length > 0);

    if (allAnswered) {
      interview.status = 'completed';

      // Calculate overall score
      const scores = interview.questions.map((q) => q.score);
      interview.overallScore = Math.round(
        (scores.reduce((sum, s) => sum + s, 0) / scores.length) * 10
      );

      interview.totalTimeTaken = interview.questions.reduce((sum, q) => sum + (q.timeSpent || 0), 0);

      // Generate overall feedback
      const avgScore = interview.overallScore / 10;
      if (avgScore >= 8) {
        interview.overallFeedback = 'Excellent performance! You demonstrated strong knowledge and clear communication. Keep up the great work!';
      } else if (avgScore >= 6) {
        interview.overallFeedback = 'Good performance with room for improvement. Focus on providing more detailed answers with specific examples.';
      } else if (avgScore >= 4) {
        interview.overallFeedback = 'Average performance. Work on strengthening your fundamentals and practice articulating your thoughts more clearly.';
      } else {
        interview.overallFeedback = 'Needs improvement. Focus on building core knowledge for this role and practice answering questions with structured responses.';
      }
    }

    await interview.save();

    res.json({
      success: true,
      data: {
        questionId,
        score: evaluation.score,
        feedback: evaluation.feedback,
        evaluation: {
          accuracy: evaluation.accuracy,
          clarity: evaluation.clarity,
          confidence: evaluation.confidence,
          completeness: evaluation.completeness,
        },
        idealAnswerPoints: evaluation.idealAnswerPoints || [],
        improvementTips: evaluation.improvementTips || [],
        interviewCompleted: allAnswered,
        overallScore: allAnswered ? interview.overallScore : null,
        overallFeedback: allAnswered ? interview.overallFeedback : null,
      },
    });
  } catch (error) {
    console.error('Evaluate error:', error);
    res.status(500).json({ success: false, message: 'Evaluation failed', error: error.message });
  }
};

/**
 * @route   GET /api/interview/history
 * @desc    Get interview history
 */
exports.getHistory = async (req, res) => {
  try {
    const interviews = await Interview.find({ userId: req.user._id })
      .select('role experienceLevel overallScore status createdAt')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({ success: true, data: interviews });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   GET /api/interview/:id
 * @desc    Get specific interview details
 */
exports.getInterview = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid interview ID' });
    }

    const interview = await Interview.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!interview) {
      return res.status(404).json({ success: false, message: 'Interview not found' });
    }

    res.json({ success: true, data: interview });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   DELETE /api/interview/:id
 * @desc    Delete an interview session
 */
exports.deleteInterview = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid interview ID' });
    }

    const interview = await Interview.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!interview) {
      return res.status(404).json({ success: false, message: 'Interview not found' });
    }

    res.json({ success: true, message: 'Interview deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * @route   GET /api/interview/analytics/summary
 * @desc    Get analytics data for the user
 */
exports.getAnalytics = async (req, res) => {
  try {
    const interviews = await Interview.find({
      userId: req.user._id,
      status: 'completed',
    }).sort({ createdAt: -1 });

    const totalInterviews = interviews.length;
    const avgScore =
      totalInterviews > 0
        ? Math.round(interviews.reduce((sum, i) => sum + i.overallScore, 0) / totalInterviews)
        : 0;

    // Score trend (last 10)
    const scoreTrend = interviews.slice(0, 10).map((i) => ({
      date: i.createdAt,
      score: i.overallScore,
      role: i.role,
    })).reverse();

    // Performance by role
    const rolePerformance = {};
    interviews.forEach((i) => {
      if (!rolePerformance[i.role]) {
        rolePerformance[i.role] = { total: 0, count: 0 };
      }
      rolePerformance[i.role].total += i.overallScore;
      rolePerformance[i.role].count += 1;
    });

    const byRole = Object.entries(rolePerformance).map(([role, data]) => ({
      role,
      avgScore: Math.round(data.total / data.count),
      count: data.count,
    }));

    res.json({
      success: true,
      data: {
        totalInterviews,
        avgScore,
        scoreTrend,
        byRole,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

/**
 * Fallback questions when AI is unavailable
 */
function getFallbackQuestions(role, experienceLevel) {
  const questionBank = {
    'Frontend Developer': [
      { question: 'Explain the difference between CSS Flexbox and Grid. When would you use each?', type: 'technical', difficulty: 'medium' },
      { question: 'What is the Virtual DOM in React and how does it improve performance?', type: 'technical', difficulty: 'medium' },
      { question: 'Explain closures in JavaScript with a practical example.', type: 'technical', difficulty: 'medium' },
      { question: 'Tell me about a challenging bug you fixed and how you approached debugging it.', type: 'behavioral', difficulty: 'medium' },
      { question: 'Where do you see yourself in 3 years and how does this role fit your career goals?', type: 'hr', difficulty: 'easy' },
    ],
    'Backend Developer': [
      { question: 'Explain the difference between SQL and NoSQL databases. When would you choose one over the other?', type: 'technical', difficulty: 'medium' },
      { question: 'What is RESTful API design? Explain the key principles.', type: 'technical', difficulty: 'medium' },
      { question: 'How do you handle authentication and authorization in a web application?', type: 'technical', difficulty: 'medium' },
      { question: 'Describe a time you had to optimize a slow database query. What was your approach?', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you handle disagreements with team members about technical decisions?', type: 'hr', difficulty: 'easy' },
    ],
    'Full Stack Developer': [
      { question: 'Explain the complete request-response cycle in a web application.', type: 'technical', difficulty: 'medium' },
      { question: 'How would you design a scalable real-time chat application?', type: 'technical', difficulty: 'hard' },
      { question: 'What are the key security considerations when building a full-stack application?', type: 'technical', difficulty: 'medium' },
      { question: 'Tell me about a project you built end-to-end. What were the biggest challenges?', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you prioritize tasks when working on multiple features simultaneously?', type: 'hr', difficulty: 'easy' },
    ],
    'Data Scientist': [
      { question: 'Explain the bias-variance tradeoff in machine learning.', type: 'technical', difficulty: 'medium' },
      { question: 'How do you handle missing data in a dataset? What techniques do you use?', type: 'technical', difficulty: 'medium' },
      { question: 'Explain the difference between supervised and unsupervised learning with examples.', type: 'technical', difficulty: 'medium' },
      { question: 'Describe a data science project that had a significant business impact.', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you communicate complex technical findings to non-technical stakeholders?', type: 'hr', difficulty: 'easy' },
    ],
    'DevOps Engineer': [
      { question: 'Explain the difference between containerization and virtualization. When would you use Docker vs VMs?', type: 'technical', difficulty: 'medium' },
      { question: 'Describe a CI/CD pipeline you have set up. What tools did you use and why?', type: 'technical', difficulty: 'medium' },
      { question: 'How would you monitor a production application? What metrics would you track?', type: 'technical', difficulty: 'medium' },
      { question: 'Tell me about a time a production system went down. How did you handle the incident?', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you stay updated with rapidly evolving DevOps tools and practices?', type: 'hr', difficulty: 'easy' },
    ],
    'Mobile Developer': [
      { question: 'Explain the difference between native, hybrid, and cross-platform mobile development. What are the trade-offs?', type: 'technical', difficulty: 'medium' },
      { question: 'How do you handle offline data synchronization in a mobile application?', type: 'technical', difficulty: 'hard' },
      { question: 'What are the best practices for optimizing mobile app performance and battery usage?', type: 'technical', difficulty: 'medium' },
      { question: 'Describe a challenging mobile app feature you implemented. What approach did you take?', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you handle user feedback and prioritize feature requests for a mobile app?', type: 'hr', difficulty: 'easy' },
    ],
    'UI/UX Designer': [
      { question: 'Walk me through your design process from user research to final handoff.', type: 'technical', difficulty: 'medium' },
      { question: 'How do you conduct usability testing? What methods do you prefer and why?', type: 'technical', difficulty: 'medium' },
      { question: 'Explain the principles of accessible design. How do you ensure your designs are WCAG compliant?', type: 'technical', difficulty: 'medium' },
      { question: 'Tell me about a time a stakeholder disagreed with your design decision. How did you handle it?', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you balance business requirements with user needs when they conflict?', type: 'hr', difficulty: 'easy' },
    ],
    'Product Manager': [
      { question: 'How do you prioritize features in a product roadmap? What frameworks do you use?', type: 'technical', difficulty: 'medium' },
      { question: 'Explain how you would measure the success of a new product feature. What KPIs would you track?', type: 'technical', difficulty: 'medium' },
      { question: 'How do you gather and synthesize customer feedback to inform product decisions?', type: 'technical', difficulty: 'medium' },
      { question: 'Describe a time you had to make a tough product decision with incomplete data.', type: 'behavioral', difficulty: 'medium' },
      { question: 'How do you manage relationships between engineering, design, and business teams?', type: 'hr', difficulty: 'easy' },
    ],
  };

  return questionBank[role] || questionBank['Full Stack Developer'];
}
