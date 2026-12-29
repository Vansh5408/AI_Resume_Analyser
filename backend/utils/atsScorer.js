/**
 * ATS Score Calculator — Multi-factor scoring engine
 *
 * Weights:
 *  1. Keyword Match Score (40%)
 *  2. Section Structure Score (20%)
 *  3. Action Verb Score (15%)
 *  4. Formatting Score (15%)
 *  5. Length & Keyword Density Score (10%)
 */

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
  // Common JD boilerplate
  'required', 'preferred', 'strong', 'years', 'year', 'team', 'teams', 'role',
  'candidate', 'candidates', 'ability', 'responsibilities', 'qualifications',
  'company', 'join', 'looking', 'help', 'good', 'great', 'must', 'plus',
  'bonus', 'eg', 'ie', 'via', 'per', 'etc', 'across', 'within', 'based',
  'make', 'like', 'knowledge', 'skills', 'skill', 'understanding', 'excellent',
  'proven', 'minimum', 'degree', 'bachelor', 'master', 'job', 'description',
  'position', 'opportunity', 'benefits', 'salary', 'location', 'remote',
  'hybrid', 'full', 'time', 'part', 'high', 'highly', 'best', 'build',
  'building', 'ensure', 'support', 'related', 'relevant', 'field', 'equivalent',
  'environment', 'tools', 'systems', 'solutions', 'develop', 'developing',
]);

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

const ACTION_VERB_REGEXES = ACTION_VERBS.map((verb) => ({
  verb,
  regex: new RegExp(`\\b${verb}\\b`, 'i'),
}));

const SECTION_KEYWORDS = {
  contact: ['contact', 'email', 'phone', 'linkedin', 'github', 'portfolio'],
  summary: ['summary', 'professional summary', 'objective', 'profile', 'about me'],
  experience: ['experience', 'work experience', 'work history', 'employment', 'career history'],
  education: ['education', 'academic background', 'academics'],
  skills: ['skills', 'technical skills', 'technologies', 'competencies', 'proficiencies', 'tech stack'],
  projects: ['projects', 'personal projects', 'side projects', 'selected projects', 'key projects'],
  certifications: ['certifications', 'certificates', 'licenses', 'awards', 'credentials'],
};

const BULLET_LINE_REGEX = /^\s*(?:[-•*►▪◦●–—]|\d+[.)])\s+\S/;
const METRICS_REGEX = /\b\d+(?:\.\d+)?%|\b\d+\+|\$\d[\d,.]*|\b\d[\d,]*\s*(?:users|customers|clients|projects|teams|engineers|requests|ms|x|k|m|million|billion|hrs|hours|days)\b/i;

function normalizeToken(raw) {
  // Strip leading/trailing punctuation while keeping internal +, #, ., /, - (e.g. c++, c#, node.js, ci/cd)
  let token = raw.toLowerCase().trim();
  token = token.replace(/^[^a-z0-9.#]+|[^a-z0-9+#]+$/g, '');
  // Drop lone leading dot unless it's a known tech like ".net"
  if (token.startsWith('.') && token !== '.net') {
    token = token.replace(/^\.+/, '');
  }
  token = token.replace(/\.+$/g, '');
  return token;
}

function tokenizeText(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const rawParts = text.toLowerCase().replace(/[^a-z0-9\s+#./-]/g, ' ').split(/\s+/);
  const tokens = [];
  for (const part of rawParts) {
    // Handle slash-joined pairs like "react/redux" except "ci/cd" and "ui/ux"
    const cleaned = normalizeToken(part);
    if (!cleaned) continue;
    if (cleaned.includes('/') && cleaned !== 'ci/cd' && cleaned !== 'ui/ux' && cleaned !== 'tcp/ip') {
      for (const sub of cleaned.split('/')) {
        const normSub = normalizeToken(sub);
        if (normSub && normSub.length >= 2) tokens.push(normSub);
      }
    } else {
      tokens.push(cleaned);
    }
  }
  return tokens;
}

const SHORT_TECH_TOKENS = new Set(['c', 'r', 'go', 'ai', 'ml', 'ui', 'ux', 'qa', 'js', 'ts', 'ci', 'cd', 'db', 's3', 'ec2']);

function isMeaningfulToken(token) {
  if (!token || STOP_WORDS.has(token)) return false;
  if (/^\d+$/.test(token)) return false;
  if (token.length >= 3) return true;
  return SHORT_TECH_TOKENS.has(token);
}

function extractKeywords(text) {
  const tokens = tokenizeText(text);
  const wordCounts = new Map();
  const meaningfulTokens = [];

  for (const token of tokens) {
    if (isMeaningfulToken(token)) {
      meaningfulTokens.push(token);
      wordCounts.set(token, (wordCounts.get(token) || 0) + 1);
    }
  }

  // Build bigrams only from adjacent meaningful tokens (neither word is a stop word)
  const bigramCounts = new Map();
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (isMeaningfulToken(a) && isMeaningfulToken(b) && a !== b) {
      const bg = `${a} ${b}`;
      bigramCounts.set(bg, (bigramCounts.get(bg) || 0) + 1);
    }
  }

  return {
    tokens,
    meaningfulTokens,
    wordCounts,
    words: [...wordCounts.keys()],
    bigramCounts,
    bigrams: [...bigramCounts.keys()],
  };
}

function calculateKeywordScore(resumeText, jdText) {
  const jd = extractKeywords(jdText);
  const resume = extractKeywords(resumeText);

  const resumeWordSet = new Set(resume.words);
  const resumeBigramSet = new Set(resume.bigrams);

  const matchedWords = [];
  const missingEntries = [];

  for (const [word, freq] of jd.wordCounts.entries()) {
    if (resumeWordSet.has(word)) {
      matchedWords.push({ word, freq });
    } else {
      missingEntries.push({ word, freq });
    }
  }

  // Sort matched and missing by JD frequency descending (most critical terms first)
  matchedWords.sort((a, b) => b.freq - a.freq);
  missingEntries.sort((a, b) => b.freq - a.freq);

  const matchedBigrams = [];
  let totalImportantBigrams = 0;
  for (const [bg, freq] of jd.bigramCounts.entries()) {
    if (freq >= 2 || resumeBigramSet.has(bg)) {
      totalImportantBigrams += 1;
      if (resumeBigramSet.has(bg)) {
        matchedBigrams.push(bg);
      }
    }
  }

  const totalJdWords = jd.words.length || 1;
  const wordCoverage = matchedWords.length / totalJdWords;
  const bigramCoverage =
    totalImportantBigrams > 0 ? matchedBigrams.length / totalImportantBigrams : wordCoverage;

  const rawScore = totalImportantBigrams > 0
    ? wordCoverage * 0.85 + bigramCoverage * 0.15
    : wordCoverage;
  const score = Math.min(100, Math.round(rawScore * 100));

  const matchedKeywords = [...new Set([...matchedWords.map((m) => m.word), ...matchedBigrams.slice(0, 10)])];
  const missingKeywords = missingEntries.slice(0, 25).map((m) => m.word);

  // Keyword density across resume tokens
  const totalResumeWords = Math.max(resume.tokens.length, 1);
  let matchedOccurrences = 0;
  for (const token of resume.meaningfulTokens) {
    if (jd.wordCounts.has(token)) matchedOccurrences += 1;
  }
  const keywordDensity = matchedOccurrences / totalResumeWords;

  return {
    score,
    matchedKeywords,
    missingKeywords,
    keywordDensity,
    totalResumeWords: resume.tokens.length,
  };
}

function escapeForRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasSectionHeading(lines, fullText, keywords) {
  for (const kw of keywords) {
    const escaped = escapeForRegex(kw);
    const headingRegex = new RegExp(`^\\s*[#*\\-–•]*\\s*${escaped}(?:\\s*[:\\-–|]|\\s*$)`, 'i');
    if (lines.some((line) => line.length <= 60 && headingRegex.test(line))) {
      return true;
    }
  }
  // Fallback for contact/email/linkedin inline clues in header
  if (keywords === SECTION_KEYWORDS.contact) {
    const emailFound = /\S+@\S+\.\S+/.test(fullText);
    const phoneFound = /\+?\d[\d\s().-]{7,}\d/.test(fullText);
    const socialFound = /\b(?:linkedin\.com|github\.com)\b/i.test(fullText);
    return emailFound || phoneFound || socialFound;
  }
  // Safe word-boundary fallback for multi-word section keywords
  for (const kw of keywords) {
    if (kw.includes(' ')) {
      const phraseRegex = new RegExp(`\\b${escapeForRegex(kw)}\\b`, 'i');
      if (phraseRegex.test(fullText)) return true;
    }
  }
  return false;
}

function calculateSectionScore(resumeText) {
  const lines = resumeText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections = {};

  for (const [section, keywords] of Object.entries(SECTION_KEYWORDS)) {
    sections[section] = hasSectionHeading(lines, resumeText, keywords);
  }

  // Core 6 sections carry full weight; Certifications adds a bonus signal when missing/present
  const coreKeys = ['contact', 'summary', 'experience', 'education', 'skills', 'projects'];
  const coreFound = coreKeys.filter((k) => sections[k]).length;
  const certBonus = sections.certifications ? 1 : 0;
  const score = Math.min(100, Math.round(((coreFound + certBonus * 0.5) / 6) * 100));

  return {
    score,
    sectionAnalysis: {
      hasContact: sections.contact,
      hasSummary: sections.summary,
      hasExperience: sections.experience,
      hasEducation: sections.education,
      hasSkills: sections.skills,
      hasProjects: sections.projects,
      hasCertifications: sections.certifications,
    },
  };
}

function calculateActionVerbScore(resumeText) {
  const used = [];
  const missing = [];

  for (const { verb, regex } of ACTION_VERB_REGEXES) {
    if (regex.test(resumeText)) {
      used.push(verb);
    } else {
      missing.push(verb);
    }
  }

  const score = Math.min(100, Math.round((used.length / 8) * 100));

  return {
    score,
    actionVerbsUsed: used,
    actionVerbsMissing: missing.slice(0, 12),
  };
}

function calculateFormattingScore(resumeText) {
  const lines = resumeText.split(/\r?\n/);
  const wordCount = resumeText.trim() ? resumeText.trim().split(/\s+/).filter(Boolean).length : 0;
  const bulletCount = lines.filter((l) => BULLET_LINE_REGEX.test(l)).length;
  const hasMetrics = METRICS_REGEX.test(resumeText);
  const hasEmail = /\S+@\S+\.\S+/.test(resumeText);
  const hasLinks = /\b(?:linkedin\.com|github\.com|https?:\/\/)\b/i.test(resumeText);

  let score = 100;

  if (bulletCount === 0) score -= 25;
  else if (bulletCount < 4) score -= 12;

  if (!hasMetrics) score -= 20;
  if (!hasEmail) score -= 15;
  if (!hasLinks) score -= 5;

  // Penalize overly long walls of text (> 450 chars with no newline break)
  const longParagraphs = lines.filter((l) => l.trim().length > 450).length;
  if (longParagraphs > 2) score -= 15;
  else if (longParagraphs > 0) score -= 8;

  // Penalize very short or bloated resumes mildly here too
  if (wordCount < 150) score -= 15;
  else if (wordCount > 1800) score -= 10;

  return {
    score: Math.max(0, Math.min(100, score)),
    wordCount,
    bulletCount,
    hasMetrics,
  };
}

function calculateLengthDensityScore(wordCount, keywordDensity) {
  // Ideal resume length: 300-1100 words (60 pts)
  let lengthPoints = 0;
  if (wordCount >= 300 && wordCount <= 1100) {
    lengthPoints = 60;
  } else if (wordCount >= 200 && wordCount < 300) {
    lengthPoints = 42;
  } else if (wordCount > 1100 && wordCount <= 1500) {
    lengthPoints = 45;
  } else if (wordCount >= 120 && wordCount < 200) {
    lengthPoints = 25;
  } else if (wordCount > 1500) {
    lengthPoints = 28;
  } else {
    lengthPoints = 10;
  }

  // Ideal JD keyword density: 2%-10% (40 pts); >18% suggests keyword stuffing
  let densityPoints = 0;
  if (keywordDensity >= 0.02 && keywordDensity <= 0.1) {
    densityPoints = 40;
  } else if (keywordDensity >= 0.01 && keywordDensity < 0.02) {
    densityPoints = 26;
  } else if (keywordDensity > 0.1 && keywordDensity <= 0.16) {
    densityPoints = 30;
  } else if (keywordDensity > 0.16) {
    densityPoints = 15;
  } else if (keywordDensity > 0) {
    densityPoints = 12;
  }

  return Math.max(0, Math.min(100, Math.round(lengthPoints + densityPoints)));
}

function buildATSSuggestions(atsResult) {
  const suggestions = [];
  if (atsResult.missingKeywords.length > 0) {
    suggestions.push(
      `Add high-priority missing keywords: ${atsResult.missingKeywords.slice(0, 8).join(', ')}`
    );
  }
  if (!atsResult.sectionAnalysis.hasSummary) {
    suggestions.push('Add a professional summary section at the top tailored to this role.');
  }
  if (!atsResult.sectionAnalysis.hasProjects) {
    suggestions.push('Add a Projects section highlighting concrete deliverables and tech stack.');
  }
  if (!atsResult.sectionAnalysis.hasSkills) {
    suggestions.push('Add a dedicated Technical Skills section for faster ATS parsing.');
  }
  if (!atsResult.sectionAnalysis.hasCertifications) {
    suggestions.push('Consider adding relevant Certifications, licenses, or coursework if applicable.');
  }
  if (atsResult.bulletCount < 4) {
    suggestions.push('Use concise bullet points under each role instead of dense paragraphs.');
  }
  if (!atsResult.hasMetrics) {
    suggestions.push('Quantify achievements with metrics (e.g., %, revenue, latency, or team size).');
  }
  if (atsResult.wordCount < 250) {
    suggestions.push('Expand your resume with more detail on impact and tools used (aim for 350–900 words).');
  } else if (atsResult.wordCount > 1300) {
    suggestions.push('Tighten older or less relevant bullets to keep the resume concise (1–2 pages).');
  }
  if (atsResult.actionVerbsUsed.length < 5 && atsResult.actionVerbsMissing.length > 0) {
    suggestions.push(
      `Start bullets with stronger action verbs like: ${atsResult.actionVerbsMissing.slice(0, 5).join(', ')}`
    );
  }
  return [...new Set(suggestions)];
}

/**
 * Master ATS score calculation
 */
function calculateATSScore(resumeText, jobDescription) {
  const safeResume = typeof resumeText === 'string' ? resumeText : '';
  const safeJD = typeof jobDescription === 'string' ? jobDescription : '';

  const keyword = calculateKeywordScore(safeResume, safeJD);
  const section = calculateSectionScore(safeResume);
  const actionVerb = calculateActionVerbScore(safeResume);
  const formatting = calculateFormattingScore(safeResume);
  const lengthDensityScore = calculateLengthDensityScore(formatting.wordCount, keyword.keywordDensity);

  const atsScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        keyword.score * 0.4 +
          section.score * 0.2 +
          actionVerb.score * 0.15 +
          formatting.score * 0.15 +
          lengthDensityScore * 0.1
      )
    )
  );

  const result = {
    atsScore,
    keywordScore: keyword.score,
    formattingScore: formatting.score,
    sectionScore: section.score,
    actionVerbScore: actionVerb.score,
    lengthDensityScore,
    matchedKeywords: keyword.matchedKeywords,
    missingKeywords: keyword.missingKeywords,
    sectionAnalysis: section.sectionAnalysis,
    actionVerbsUsed: actionVerb.actionVerbsUsed,
    actionVerbsMissing: actionVerb.actionVerbsMissing,
    wordCount: formatting.wordCount,
    bulletCount: formatting.bulletCount,
    hasMetrics: formatting.hasMetrics,
  };

  result.suggestions = buildATSSuggestions(result);
  return result;
}

module.exports = { calculateATSScore, buildATSSuggestions };
