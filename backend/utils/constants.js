const ROLES = [
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Data Scientist',
  'DevOps Engineer',
  'Mobile Developer',
  'UI/UX Designer',
  'Product Manager',
];

const EXPERIENCE_LEVELS = ['Fresher', '1-2 Years', '3-5 Years', 'Senior (5+)'];

const INTERVIEW_FOCUS = ['mixed', 'technical', 'behavioral'];

const COVER_LETTER_TONES = ['professional', 'enthusiastic', 'concise'];

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const MAX_PAGINATION_PAGE = 10000;
const DIGITS_ONLY_REGEX = /^\d+$/;
const ANSI_ESCAPE_REGEX = /(?:\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_])/g;
const BIDI_OVERRIDE_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidObjectId(id) {
  return typeof id === 'string' && OBJECT_ID_REGEX.test(id);
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254 || /\s/.test(trimmed)) return false;
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx !== trimmed.lastIndexOf('@')) return false;
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (local.startsWith('.') || local.endsWith('.')) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  const lastDot = domain.lastIndexOf('.');
  if (lastDot <= 0 || domain.length - lastDot - 1 < 2) return false;
  return true;
}

function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

function clampNumber(value, min, max, fallback) {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback === 0 ? 0 : fallback;
  }
  const clamped = Math.max(low, Math.min(high, value));
  return clamped === 0 ? 0 : clamped;
}

function clampScore(value, fallback = 5, max = 10) {
  const safeMax = typeof max === 'number' && Number.isFinite(max) && max > 0 ? max : 10;
  const safeFallback = clampNumber(fallback, 0, safeMax, 0);
  const rounded = Math.round(clampNumber(value, 0, safeMax, safeFallback));
  return rounded === 0 ? 0 : rounded;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeFilename(name, fallback = 'report') {
  if (typeof name !== 'string') return fallback;
  const base = name.split(/[/\\]/).pop() || fallback;
  const cleaned = base
    .replace(/[\r\n\t\0"]/g, '')
    .replace(/\.[^/.]+$/, '')
    .replace(/\.\.+/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
    .replace(/^[-.]+|[-.]+$/g, '');
  return cleaned || fallback;
}

function sanitizeOriginalFilename(name) {
  if (typeof name !== 'string') return 'resume.pdf';
  const base = name.split(/[/\\]/).pop() || 'resume.pdf';
  const cleaned = base
    .replace(ANSI_ESCAPE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(/[\x00-\x1f\x7f<>:"|?*]+/g, '')
    .trim()
    .slice(0, 180);
  return cleaned || 'resume.pdf';
}

function parsePagination(query, defaultLimit = 20, maxLimit = 50) {
  const rawPage =
    typeof query?.page === 'string' && DIGITS_ONLY_REGEX.test(query.page)
      ? Number.parseInt(query.page, 10)
      : Number.NaN;
  const rawLimit =
    typeof query?.limit === 'string' && DIGITS_ONLY_REGEX.test(query.limit)
      ? Number.parseInt(query.limit, 10)
      : Number.NaN;
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.min(rawPage, MAX_PAGINATION_PAGE) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

function escapeXmlTags(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false;
  // Standard PDF header starts with %PDF- (0x25 0x50 0x44 0x46 0x2D)
  return (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  );
}

function buildOverallFeedback(overallScore) {
  const avgScore = overallScore / 10;
  if (avgScore >= 8) {
    return 'Excellent performance! You demonstrated strong knowledge and clear communication. Keep up the great work!';
  }
  if (avgScore >= 6) {
    return 'Good performance with room for improvement. Focus on providing more detailed answers with specific examples.';
  }
  if (avgScore >= 4) {
    return 'Average performance. Work on strengthening your fundamentals and practice articulating your thoughts more clearly.';
  }
  return 'Needs improvement. Focus on building core knowledge for this role and practice answering questions with structured responses.';
}

module.exports = {
  ROLES,
  EXPERIENCE_LEVELS,
  INTERVIEW_FOCUS,
  COVER_LETTER_TONES,
  AppError,
  isNonEmptyString,
  isValidObjectId,
  isValidEmail,
  normalizeEmail,
  clampNumber,
  clampScore,
  escapeRegex,
  sanitizeFilename,
  sanitizeOriginalFilename,
  parsePagination,
  escapeXmlTags,
  isPdfBuffer,
  buildOverallFeedback,
};
