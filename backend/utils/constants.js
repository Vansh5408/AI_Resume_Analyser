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

const MAX_PAGINATION_PAGE = 200;
const DEFAULT_DAILY_AI_LIMIT = 60;
const DIGITS_ONLY_REGEX = /^\d+$/;
const ANSI_ESCAPE_REGEX = /(?:\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_])/g;
const BIDI_OVERRIDE_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_CHARS_ALL_REGEX = /[\x00-\x1f\x7f]/g;
const CONTROL_CHARS_MULTILINE_REGEX = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const REDACT_OPENAI_KEY_REGEX = /sk-[A-Za-z0-9_-]{8,}/g;
const REDACT_BEARER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const REDACT_MONGO_URI_REGEX = /(mongodb(?:\+srv)?):\/\/[^\s"'<>]+/gi;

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

function sanitizeSingleLine(value, maxLen) {
  if (typeof value !== 'string') return '';
  let cleaned = value
    .replace(ANSI_ESCAPE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(CONTROL_CHARS_ALL_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (typeof maxLen === 'number' && Number.isFinite(maxLen) && maxLen > 0) {
    cleaned = cleaned.slice(0, maxLen).trim();
  }
  return cleaned;
}

function escapeXmlTags(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(ANSI_ESCAPE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(CONTROL_CHARS_MULTILINE_REGEX, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function redactSensitiveText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(REDACT_OPENAI_KEY_REGEX, 'sk-[REDACTED]')
    .replace(REDACT_BEARER_REGEX, 'Bearer [REDACTED]')
    .replace(REDACT_MONGO_URI_REGEX, '$1://[REDACTED]');
}

function getDailyAiLimit() {
  const raw = typeof process.env.DAILY_AI_LIMIT === 'string' ? process.env.DAILY_AI_LIMIT.trim() : '';
  if (!raw || !DIGITS_ONLY_REGEX.test(raw)) return DEFAULT_DAILY_AI_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_DAILY_AI_LIMIT;
}

async function consumeAiQuota(UserModel, userId) {
  const limit = getDailyAiLimit();
  if (limit <= 0 || !UserModel || !userId) return false;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const updated = await UserModel.findOneAndUpdate(
    {
      _id: userId,
      $or: [
        { aiUsageDate: { $ne: todayUtc } },
        { aiUsageCount: { $lt: limit } },
        { aiUsageCount: null },
      ],
    },
    [
      {
        $set: {
          aiUsageCount: {
            $cond: [
              { $eq: ['$aiUsageDate', todayUtc] },
              { $add: [{ $ifNull: ['$aiUsageCount', 0] }, 1] },
              1,
            ],
          },
          aiUsageDate: todayUtc,
        },
      },
    ],
    { new: true, projection: { _id: 1 } }
  );
  return Boolean(updated);
}

function createRequestAbortController(res) {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  if (res && typeof res.on === 'function') {
    res.on('close', onClose);
  }
  const cleanup = () => {
    if (res && typeof res.off === 'function') {
      res.off('close', onClose);
    } else if (res && typeof res.removeListener === 'function') {
      res.removeListener('close', onClose);
    }
  };
  return { controller, cleanup };
}

function isPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;
  // Standard PDF header starts with %PDF-1.x or %PDF-2.x
  return (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d &&
    (buffer[5] === 0x31 || buffer[5] === 0x32) &&
    buffer[6] === 0x2e &&
    buffer[7] >= 0x30 &&
    buffer[7] <= 0x39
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
  sanitizeSingleLine,
  parsePagination,
  escapeXmlTags,
  redactSensitiveText,
  getDailyAiLimit,
  consumeAiQuota,
  createRequestAbortController,
  isPdfBuffer,
  buildOverallFeedback,
};
