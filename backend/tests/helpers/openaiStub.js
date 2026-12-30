'use strict';

/**
 * Installs a deterministic stub for backend/utils/openai.js into require.cache
 * BEFORE controllers/server are loaded so zero real OpenAI network calls occur.
 */
function installOpenAiStub() {
  const resolvedPath = require.resolve('../../utils/openai');

  const state = {
    configured: true,
    throwMessage: null,
    delayMs: 0,
    calls: {
      analyze: 0,
      improve: 0,
      coverLetter: 0,
      questions: 0,
      evaluate: 0,
    },
    evaluateScore: 8,
    customAnalyze: null,
    customImprove: null,
    customCoverLetter: null,
    customQuestions: null,
    customEvaluate: null,
  };

  const reset = (overrides = {}) => {
    state.configured = true;
    state.throwMessage = null;
    state.delayMs = 0;
    state.evaluateScore = 8;
    state.customAnalyze = null;
    state.customImprove = null;
    state.customCoverLetter = null;
    state.customQuestions = null;
    state.customEvaluate = null;
    state.calls = { analyze: 0, improve: 0, coverLetter: 0, questions: 0, evaluate: 0 };
    Object.assign(state, overrides);
  };

  const maybeDelayAndThrow = async (signal) => {
    if (state.delayMs > 0) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, state.delayMs);
        if (signal) {
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            },
            { once: true }
          );
        }
      });
    }
    if (state.throwMessage) {
      throw new Error(state.throwMessage);
    }
  };

  const stubExports = {
    isAiConfigured: () => state.configured,

    analyzeResumeWithAI: async (resumeText, jobDescription, options = {}) => {
      state.calls.analyze += 1;
      await maybeDelayAndThrow(options.signal);
      if (state.customAnalyze) return state.customAnalyze(resumeText, jobDescription, options);
      return {
        overallAssessment: 'Strong full-stack match with clear backend experience.',
        matchScore: 82,
        suggestions: ['Add Kubernetes and Redis project metrics.'],
        missingSkills: ['Kubernetes', 'GraphQL', 'Redis'],
        strongPoints: ['Solid Node.js and React delivery record.'],
        weakPoints: ['Missing container orchestration depth.'],
        improvedSummary: 'Full Stack Engineer delivering scalable React and Node.js systems.',
        phrasingImprovements: [
          { original: 'Worked on APIs', improved: 'Architected REST APIs handling 50k users.' },
        ],
        keywordDensityIssues: [],
        formattingTips: ['Keep bullets concise and metric-led.'],
        industryInsights: 'Cloud-native observability distinguishes senior candidates.',
      };
    },

    generateImprovedResume: async (resumeText, jobDescription, options = {}) => {
      state.calls.improve += 1;
      await maybeDelayAndThrow(options.signal);
      if (state.customImprove) return state.customImprove(resumeText, jobDescription, options);
      return {
        improvedSummary: 'Improved summary tailored to Full Stack Developer role.',
        improvedBulletPoints: [
          { original: 'Built APIs', improved: 'Architected REST APIs serving 50,000+ users.' },
        ],
        suggestedSkillsSection: ['React', 'Node.js', 'TypeScript', 'Docker'],
        additionalSections: ['Open Source Contributions'],
        overallTips: 'Highlight measurable impact on every bullet.',
      };
    },

    generateCoverLetter: async (params) => {
      state.calls.coverLetter += 1;
      await maybeDelayAndThrow(params.signal);
      if (state.customCoverLetter) return state.customCoverLetter(params);
      return {
        subjectLine: `Application for ${params.companyName} — ${params.candidateName || 'Candidate'}`,
        content: `Dear ${params.hiringManager || `${params.companyName} Team`},\n\nExcited to apply to ${params.companyName}.`,
      };
    },

    generateInterviewQuestions: async (role, experienceLevel, count = 5, options = {}) => {
      state.calls.questions += 1;
      await maybeDelayAndThrow(options.signal);
      if (state.customQuestions) return state.customQuestions(role, experienceLevel, count, options);
      return Array.from({ length: count }, (_, idx) => ({
        question: `Mock ${role} question #${idx + 1} for ${experienceLevel}?`,
        type: idx === count - 1 ? 'behavioral' : 'technical',
        difficulty: idx === 0 ? 'easy' : idx === count - 1 ? 'hard' : 'medium',
        expectedTopics: ['architecture', 'trade-offs'],
        timeLimit: 180,
      }));
    },

    evaluateAnswer: async (question, answer, role, experienceLevel, options = {}) => {
      state.calls.evaluate += 1;
      await maybeDelayAndThrow(options.signal);
      if (state.customEvaluate) {
        return state.customEvaluate(question, answer, role, experienceLevel, options);
      }
      const s = state.evaluateScore;
      return {
        score: s,
        accuracy: s,
        clarity: s,
        confidence: s,
        completeness: s,
        depth: s,
        feedback: `Evaluated answer for ${role}.`,
        idealAnswerPoints: ['Explain trade-offs', 'Provide metrics'],
        improvementTips: ['Be concise'],
        sampleAnswer: 'A structured model answer explaining context, action, and outcome.',
      };
    },
  };

  require.cache[resolvedPath] = {
    id: resolvedPath,
    filename: resolvedPath,
    loaded: true,
    exports: stubExports,
  };

  return { state, reset, stubExports };
}

module.exports = { installOpenAiStub };
