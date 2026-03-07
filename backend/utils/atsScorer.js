/**
 * ATS Score Calculator — Multi-factor scoring engine
 *
 * Factors:
 *  1. Keyword Match Score (40%)
 *  2. Section Structure Score (20%)
 *  3. Action Verb Score (15%)
 *  4. Formatting Score (15%)
 *  5. Length & Density Score (10%)
 */

// Common stop words to filter out
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'could', 'should', 'may', 'might', 'shall', 'can', 'need', 'dare', 'ought',
  'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as',
  'into', 'through', 'during', 'before', 'after', 'above', 'below', 'between',
  'out', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'here',
  'there', 'when', 'where', 'why', 'how', 'all', 'both', 'each', 'few', 'more',
  'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
  'so', 'than', 'too', 'very', 'just', 'because', 'if', 'while', 'about',
  'up', 'it', 'its', 'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he',
  'his', 'she', 'her', 'they', 'them', 'their', 'this', 'that', 'these',
  'those', 'what', 'which', 'who', 'whom', 'am', 'etc', 'also', 'using',
  'work', 'working', 'experience', 'including', 'well', 'new', 'able',
]);

// Strong action verbs for resumes
const ACTION_VERBS = [
  'achieved', 'administered', 'analyzed', 'architected', 'automated',
  'built', 'collaborated', 'configured', 'created', 'delivered',
  'deployed', 'designed', 'developed', 'documented', 'engineered',
  'enhanced', 'established', 'executed', 'implemented', 'improved',
  'increased', 'integrated', 'launched', 'led', 'managed',
  'mentored', 'migrated', 'monitored', 'optimized', 'orchestrated',
  'performed', 'planned', 'reduced', 'refactored', 'resolved',
  'scaled', 'spearheaded', 'streamlined', 'supervised', 'tested',
  'transformed', 'troubleshot', 'upgraded', 'utilized',
];

// Resume sections to check
const SECTION_KEYWORDS = {
  contact: ['email', 'phone', 'linkedin', 'github', 'address', 'contact'],
  summary: ['summary', 'objective', 'profile', 'about'],
  experience: ['experience', 'work history', 'employment', 'professional'],
  education: ['education', 'degree', 'university', 'college', 'academic'],
  skills: ['skills', 'technologies', 'technical skills', 'competencies', 'proficiencies'],
  projects: ['projects', 'portfolio', 'personal projects', 'side projects'],
};

/**
 * Extract meaningful keywords from text
 */
function extractKeywords(text) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s\+\#\.]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

  // Also extract multi-word phrases (bigrams)
  const tokens = text.toLowerCase().split(/\s+/);
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }

  return { words: [...new Set(words)], bigrams: [...new Set(bigrams)] };
}

/**
 * Calculate keyword match score
 */
function calculateKeywordScore(resumeText, jdText) {
  const jdKeywords = extractKeywords(jdText);
  const resumeKeywords = extractKeywords(resumeText);

  const resumeWordSet = new Set(resumeKeywords.words);
  const resumeBigramSet = new Set(resumeKeywords.bigrams);

  const matched = [];
  const missing = [];

  // Check single keywords
  jdKeywords.words.forEach((word) => {
    if (resumeWordSet.has(word)) {
      matched.push(word);
    } else {
      missing.push(word);
    }
  });

  // Check bigrams for technical terms
  jdKeywords.bigrams.forEach((bigram) => {
    if (resumeBigramSet.has(bigram) && !STOP_WORDS.has(bigram.split(' ')[0])) {
      matched.push(bigram);
    }
  });

  const uniqueMatched = [...new Set(matched)];
  const uniqueMissing = [...new Set(missing)].slice(0, 20); // Top 20 missing

  const totalJdKeywords = jdKeywords.words.length || 1;
  const score = Math.min(100, Math.round((uniqueMatched.length / totalJdKeywords) * 100));

  return { score, matchedKeywords: uniqueMatched, missingKeywords: uniqueMissing };
}

/**
 * Check resume section structure
 */
function calculateSectionScore(resumeText) {
  const text = resumeText.toLowerCase();
  const sections = {};

  for (const [section, keywords] of Object.entries(SECTION_KEYWORDS)) {
    sections[section] = keywords.some((kw) => text.includes(kw));
  }

  const totalSections = Object.keys(sections).length;
  const foundSections = Object.values(sections).filter(Boolean).length;
  const score = Math.round((foundSections / totalSections) * 100);

  return {
    score,
    sectionAnalysis: {
      hasContact: sections.contact,
      hasSummary: sections.summary,
      hasExperience: sections.experience,
      hasEducation: sections.education,
      hasSkills: sections.skills,
      hasProjects: sections.projects,
    },
  };
}

/**
 * Check action verb usage
 */
function calculateActionVerbScore(resumeText) {
  const text = resumeText.toLowerCase();
  const used = ACTION_VERBS.filter((verb) => text.includes(verb));
  const missing = ACTION_VERBS.filter((verb) => !text.includes(verb)).slice(0, 10);

  const score = Math.min(100, Math.round((used.length / 10) * 100)); // Expect at least 10

  return { score, actionVerbsUsed: used, actionVerbsMissing: missing };
}

/**
 * Calculate formatting score based on heuristics
 */
function calculateFormattingScore(resumeText) {
  let score = 100;
  const lines = resumeText.split('\n');

  // Check reasonable length (300–1200 words)
  const wordCount = resumeText.split(/\s+/).length;
  if (wordCount < 150) score -= 30;
  else if (wordCount < 300) score -= 15;
  else if (wordCount > 1500) score -= 20;

  // Check for bullet points / list items
  const hasBullets = lines.some((l) => /^[\s]*[-•*►]/.test(l));
  if (!hasBullets) score -= 15;

  // Check for numbers / quantified achievements
  const hasNumbers = /\d+%|\d+\+|\$\d+|\d+ (users|customers|projects|teams)/i.test(resumeText);
  if (!hasNumbers) score -= 10;

  // Check for email
  const hasEmail = /\S+@\S+\.\S+/.test(resumeText);
  if (!hasEmail) score -= 10;

  return { score: Math.max(0, score) };
}

/**
 * Master ATS score calculation
 */
function calculateATSScore(resumeText, jobDescription) {
  const keyword = calculateKeywordScore(resumeText, jobDescription);
  const section = calculateSectionScore(resumeText);
  const actionVerb = calculateActionVerbScore(resumeText);
  const formatting = calculateFormattingScore(resumeText);

  // Weighted composite score
  const atsScore = Math.round(
    keyword.score * 0.4 +
    section.score * 0.2 +
    actionVerb.score * 0.15 +
    formatting.score * 0.15 +
    Math.min(keyword.score, 100) * 0.1 // density bonus
  );

  return {
    atsScore: Math.min(100, atsScore),
    keywordScore: keyword.score,
    formattingScore: formatting.score,
    matchedKeywords: keyword.matchedKeywords,
    missingKeywords: keyword.missingKeywords,
    sectionAnalysis: section.sectionAnalysis,
    sectionScore: section.score,
    actionVerbScore: actionVerb.score,
    actionVerbsUsed: actionVerb.actionVerbsUsed,
    actionVerbsMissing: actionVerb.actionVerbsMissing,
  };
}

module.exports = { calculateATSScore };
