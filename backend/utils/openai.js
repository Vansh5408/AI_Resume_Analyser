const { OpenAI } = require('openai');

let openai;
try {
  openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });
} catch (err) {
  console.warn('⚠️ OpenAI client init warning:', err.message);
}

/**
 * Safely call OpenAI with retry logic
 */
async function callOpenAI(messages, options = {}) {
  if (!openai || !process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'sk-your-openai-api-key-here') {
    throw new Error('OpenAI API key not configured');
  }

  const { temperature = 0.3, max_tokens = 2000, retries = 2 } = options;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages,
        temperature,
        max_tokens,
        response_format: { type: 'json_object' },
      });
      return response.choices[0].message.content.trim();
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
}

/**
 * Analyze resume against job description using AI
 */
async function analyzeResumeWithAI(resumeText, jobDescription) {
  const prompt = `You are an expert ATS (Applicant Tracking System) analyzer, career coach, and resume consultant with 15 years of experience.

Perform a comprehensive analysis of the following resume against the provided job description. Be specific, actionable, and data-driven.

RESUME:
"""
${resumeText.substring(0, 5000)}
"""

JOB DESCRIPTION:
"""
${jobDescription.substring(0, 3000)}
"""

Respond in valid JSON format:
{
  "overallAssessment": "3-4 sentence detailed summary of match quality with specific percentages",
  "matchScore": 75,
  "suggestions": ["specific suggestion 1", "specific suggestion 2", "suggestion 3", "suggestion 4", "suggestion 5", "suggestion 6"],
  "missingSkills": ["skill1", "skill2", "skill3"],
  "strongPoints": ["specific strong point 1", "specific strong point 2", "strong point 3"],
  "weakPoints": ["specific weakness 1", "specific weakness 2", "weakness 3"],
  "improvedSummary": "A full professional summary paragraph tailored to the JD (50-80 words)",
  "phrasingImprovements": [
    {"original": "original weak phrase from resume", "improved": "Enhanced version with metrics and action verbs"},
    {"original": "another weak phrase", "improved": "Better version"}
  ],
  "keywordDensityIssues": ["keyword with too few mentions", "keyword missing entirely"],
  "formattingTips": ["formatting tip 1", "formatting tip 2"],
  "industryInsights": "1-2 sentences about what makes candidates stand out for this specific role"
}`;

  const content = await callOpenAI(
    [
      { role: 'system', content: 'You are an expert ATS resume analyzer with deep knowledge of hiring processes. Always respond in valid JSON only. Be specific and actionable in every suggestion.' },
      { role: 'user', content: prompt },
    ],
    { temperature: 0.3, max_tokens: 2500 }
  );

  try {
    return JSON.parse(content);
  } catch {
    return {
      overallAssessment: content,
      suggestions: [],
      missingSkills: [],
      strongPoints: [],
      weakPoints: [],
      improvedSummary: '',
      phrasingImprovements: [],
      keywordDensityIssues: [],
      formattingTips: [],
      industryInsights: '',
    };
  }
}

/**
 * Generate interview questions using AI
 */
async function generateInterviewQuestions(role, experienceLevel, count = 5) {
  const prompt = `You are a senior technical interviewer at a top tech company conducting a real interview.

Generate exactly ${count} high-quality interview questions for a ${role} position at ${experienceLevel} level.

Requirements:
- 3 Technical questions (coding concepts, system design, or domain-specific problems relevant to ${role})
- 1 Behavioral question (STAR method applicable, real-world scenario)
- 1 HR/Situational question (culture fit, career goals, problem-solving)
- Questions should progressively increase in difficulty
- Make questions specific to the ${role} domain, not generic
- For ${experienceLevel} level, calibrate complexity appropriately

Respond in valid JSON format:
{
  "questions": [
    {
      "question": "detailed question text here",
      "type": "technical",
      "difficulty": "easy",
      "expectedTopics": ["topic1", "topic2"],
      "timeLimit": 120
    },
    {
      "question": "another question",
      "type": "technical",
      "difficulty": "medium",
      "expectedTopics": ["topic1"],
      "timeLimit": 180
    }
  ]
}`;

  const content = await callOpenAI(
    [
      { role: 'system', content: 'You are an expert interviewer at a leading tech company. Generate realistic, challenging interview questions. Always respond in valid JSON only.' },
      { role: 'user', content: prompt },
    ],
    { temperature: 0.7, max_tokens: 2000 }
  );

  try {
    const parsed = JSON.parse(content);
    return parsed.questions || [];
  } catch {
    return [];
  }
}

/**
 * Evaluate an interview answer using AI
 */
async function evaluateAnswer(question, answer, role, experienceLevel) {
  const prompt = `You are a senior technical interviewer at a top company evaluating a candidate's answer in a real interview.

ROLE: ${role}
EXPERIENCE LEVEL: ${experienceLevel}

QUESTION: "${question}"

CANDIDATE'S ANSWER: "${answer.substring(0, 3000)}"

Evaluate this answer thoroughly. Consider:
1. Technical accuracy — Are the facts correct? Are concepts properly explained?
2. Clarity — Is the answer well-structured? Easy to follow?
3. Confidence — Does the candidate sound knowledgeable or uncertain?
4. Completeness — Does it cover all aspects of the question?
5. Depth — Does it go beyond surface-level answers?

Respond in valid JSON format:
{
  "score": 7,
  "accuracy": 8,
  "clarity": 7,
  "confidence": 6,
  "completeness": 7,
  "depth": 6,
  "feedback": "Detailed 3-4 sentence constructive feedback. Be specific about what was good and what needs improvement.",
  "idealAnswerPoints": ["key point 1 the answer should cover", "key point 2", "key point 3"],
  "improvementTips": ["actionable tip 1 to improve", "actionable tip 2", "tip 3"],
  "sampleAnswer": "A brief 2-3 sentence model answer or key talking points the candidate should have mentioned"
}

Score each metric from 0 to 10. Be fair but rigorous — a score of 7+ means genuinely good.`;

  const content = await callOpenAI(
    [
      { role: 'system', content: 'You are an expert interviewer providing detailed, constructive, fair feedback. Always respond in valid JSON only.' },
      { role: 'user', content: prompt },
    ],
    { temperature: 0.3, max_tokens: 1200 }
  );

  try {
    return JSON.parse(content);
  } catch {
    return {
      score: 5,
      accuracy: 5,
      clarity: 5,
      confidence: 5,
      completeness: 5,
      depth: 5,
      feedback: content,
      idealAnswerPoints: [],
      improvementTips: [],
      sampleAnswer: '',
    };
  }
}

/**
 * Generate an AI-improved resume summary
 */
async function generateImprovedResume(resumeText, jobDescription) {
  const prompt = `You are an expert resume writer and career coach.

Given the following resume and target job description, generate an improved version of key resume sections.

CURRENT RESUME:
"""
${resumeText.substring(0, 5000)}
"""

TARGET JOB DESCRIPTION:
"""
${jobDescription.substring(0, 2000)}
"""

Respond in valid JSON format:
{
  "improvedSummary": "A powerful 3-4 sentence professional summary tailored to the JD",
  "improvedBulletPoints": [
    {"original": "Original bullet point from resume", "improved": "Enhanced version with metrics, action verbs, and JD alignment"},
    {"original": "Another bullet", "improved": "Better version"}
  ],
  "suggestedSkillsSection": ["Skill 1", "Skill 2", "Skill 3", "Skill 4", "Skill 5"],
  "additionalSections": ["Recommended section to add 1", "Recommended section to add 2"],
  "overallTips": "2-3 sentences of general advice for improving this resume"
}`;

  const content = await callOpenAI(
    [
      { role: 'system', content: 'You are an expert resume writer. Generate polished, ATS-optimized resume content. Always respond in valid JSON.' },
      { role: 'user', content: prompt },
    ],
    { temperature: 0.4, max_tokens: 2000 }
  );

  try {
    return JSON.parse(content);
  } catch {
    return { improvedSummary: '', improvedBulletPoints: [], suggestedSkillsSection: [], additionalSections: [], overallTips: content };
  }
}

module.exports = {
  analyzeResumeWithAI,
  generateInterviewQuestions,
  evaluateAnswer,
  generateImprovedResume,
};
