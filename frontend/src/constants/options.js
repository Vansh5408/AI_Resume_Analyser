export const ROLES = [
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Data Scientist',
  'DevOps Engineer',
  'Mobile Developer',
  'UI/UX Designer',
  'Product Manager',
];

export const LEVELS = ['Fresher', '1-2 Years', '3-5 Years', 'Senior (5+)'];

export const FOCUS_OPTIONS = [
  { value: 'mixed', label: 'Mixed', desc: 'Balanced technical & behavioral' },
  { value: 'technical', label: 'Technical', desc: 'Deep architecture & coding' },
  { value: 'behavioral', label: 'Behavioral', desc: 'Leadership & STAR stories' },
];

export const QUESTION_COUNTS = [3, 4, 5, 6, 7, 8];

export const COVER_LETTER_TONES = [
  { value: 'professional', label: 'Professional' },
  { value: 'enthusiastic', label: 'Enthusiastic' },
  { value: 'concise', label: 'Concise' },
];

export const WORKSPACE_PREFIXES = [
  '/dashboard',
  '/resume-analyzer',
  '/interview',
  '/analytics',
  '/profile',
];

export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export function isValidObjectId(value) {
  return typeof value === 'string' && OBJECT_ID_REGEX.test(value);
}

export function getUtf8ByteLength(value) {
  return new TextEncoder().encode(String(value ?? '')).length;
}

export const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'letmein123',
  'admin123',
  'welcome1',
  'iloveyou',
]);

export function isWeakPassword(password) {
  if (typeof password !== 'string') return true;
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) return true;
  const chars = Array.from(password);
  return chars.length > 0 && chars.every((ch) => ch === chars[0]);
}

export function isValidEmail(email) {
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

export const SECTION_LABELS = {
  hasContact: 'Contact Info',
  hasContactInfo: 'Contact Info',
  hasSummary: 'Summary',
  hasExperience: 'Experience',
  hasEducation: 'Education',
  hasSkills: 'Skills',
  hasProjects: 'Projects',
  hasCertifications: 'Certifications',
};

export function formatSectionLabel(key) {
  if (typeof key !== 'string') return '';
  if (Object.hasOwn(SECTION_LABELS, key)) return SECTION_LABELS[key];
  return key
    .replace(/^has/, '')
    .replace(/([A-Z])/g, ' $1')
    .trim();
}

export function clampScore(value, max = 100) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(max, Math.max(0, num));
}

// Accessible WCAG AA text classes for both Porcelain Light and Obsidian Dark
export function getScoreTextClass(score, scale = 100) {
  const pct = scale === 10 ? clampScore(score, 10) * 10 : clampScore(score, 100);
  if (pct >= 75) return 'text-emerald-700 dark:text-emerald-400';
  if (pct >= 55) return 'text-amber-700 dark:text-amber-400';
  if (pct >= 35) return 'text-orange-700 dark:text-orange-400';
  return 'text-rose-700 dark:text-rose-400';
}

export function getScoreBarClass(score, scale = 100) {
  const pct = scale === 10 ? clampScore(score, 10) * 10 : clampScore(score, 100);
  if (pct >= 75) return 'bg-gradient-to-r from-emerald-500 to-teal-400';
  if (pct >= 55) return 'bg-gradient-to-r from-amber-500 to-yellow-400';
  if (pct >= 35) return 'bg-gradient-to-r from-orange-500 to-amber-400';
  return 'bg-gradient-to-r from-rose-600 to-rose-400';
}

export function getScoreColors(score, isDark = false) {
  const safe = clampScore(score, 100);
  if (safe >= 80) {
    return {
      stroke: isDark ? '#2dd4bf' : '#0d9488',
      strokeEnd: isDark ? '#34d399' : '#10b981',
      text: isDark ? '#5eead4' : '#0f766e',
      bg: isDark ? 'rgba(45, 212, 191, 0.12)' : '#f0fdfa',
      glow: 'rgba(45, 212, 191, 0.38)',
      badge:
        'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25',
    };
  }
  if (safe >= 60) {
    return {
      stroke: isDark ? '#818cf8' : '#4f46e5',
      strokeEnd: isDark ? '#2dd4bf' : '#0d9488',
      text: isDark ? '#a5b4fc' : '#4338ca',
      bg: isDark ? 'rgba(129, 140, 248, 0.12)' : '#eef2ff',
      glow: 'rgba(129, 140, 248, 0.38)',
      badge:
        'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/25',
    };
  }
  if (safe >= 40) {
    return {
      stroke: isDark ? '#fbbf24' : '#d97706',
      strokeEnd: isDark ? '#fb923c' : '#ea580c',
      text: isDark ? '#fcd34d' : '#b45309',
      bg: isDark ? 'rgba(251, 191, 36, 0.12)' : '#fffbeb',
      glow: 'rgba(251, 191, 36, 0.34)',
      badge:
        'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25',
    };
  }
  return {
    stroke: isDark ? '#fb7185' : '#e11d48',
    strokeEnd: isDark ? '#f97316' : '#dc2626',
    text: isDark ? '#fda4af' : '#be123c',
    bg: isDark ? 'rgba(251, 113, 133, 0.12)' : '#fff1f2',
    glow: 'rgba(251, 113, 133, 0.34)',
    badge:
      'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25',
  };
}

export function formatDate(value, options = {}) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  });
}

export function formatShortDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (sec === 0) return '0m';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  return `${remSec}s`;
}

export function formatTimer(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}

export function getResourceId(item) {
  return item?.id || item?._id || '';
}

export function getPasswordStrength(password) {
  if (!password) {
    return {
      score: 0,
      label: '',
      color: 'bg-subtle',
      textClass: 'text-ink-muted',
    };
  }
  if (isWeakPassword(password)) {
    return {
      score: 1,
      label: 'Weak (common or repeated)',
      color: 'bg-rose-500',
      textClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (score <= 1) {
    return {
      score: 1,
      label: 'Weak',
      color: 'bg-rose-500',
      textClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (score === 2) {
    return {
      score: 2,
      label: 'Fair',
      color: 'bg-amber-500',
      textClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  if (score === 3) {
    return {
      score: 3,
      label: 'Good',
      color: 'bg-indigo-500 dark:bg-indigo-400',
      textClass: 'text-indigo-700 dark:text-indigo-300',
    };
  }
  return {
    score: 4,
    label: 'Strong',
    color: 'bg-emerald-500 dark:bg-teal-400',
    textClass: 'text-emerald-700 dark:text-teal-300',
  };
}
