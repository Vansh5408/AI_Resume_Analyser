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

export const SECTION_LABELS = {
  hasContactInfo: 'Contact Info',
  hasSummary: 'Summary',
  hasExperience: 'Experience',
  hasEducation: 'Education',
  hasSkills: 'Skills',
  hasProjects: 'Projects',
  hasCertifications: 'Certifications',
};

export function formatSectionLabel(key) {
  if (SECTION_LABELS[key]) return SECTION_LABELS[key];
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

// Accessible WCAG AA text classes for scores (darker hues on light backgrounds)
export function getScoreTextClass(score, scale = 100) {
  const pct = scale === 10 ? clampScore(score, 10) * 10 : clampScore(score, 100);
  if (pct >= 75) return 'text-emerald-700';
  if (pct >= 55) return 'text-amber-700';
  if (pct >= 35) return 'text-orange-700';
  return 'text-red-700';
}

export function getScoreBarClass(score, scale = 100) {
  const pct = scale === 10 ? clampScore(score, 10) * 10 : clampScore(score, 100);
  if (pct >= 75) return 'bg-emerald-500';
  if (pct >= 55) return 'bg-amber-500';
  if (pct >= 35) return 'bg-orange-500';
  return 'bg-red-500';
}

export function getScoreColors(score) {
  const safe = clampScore(score, 100);
  if (safe >= 80) return { stroke: '#16a34a', text: '#15803d', bg: '#f0fdf4' };
  if (safe >= 60) return { stroke: '#ca8a04', text: '#a16207', bg: '#fefce8' };
  if (safe >= 40) return { stroke: '#ea580c', text: '#c2410c', bg: '#fff7ed' };
  return { stroke: '#dc2626', text: '#b91c1c', bg: '#fef2f2' };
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
  if (!password) return { score: 0, label: '', color: 'bg-slate-200', textClass: 'text-slate-500' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500', textClass: 'text-red-700' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500', textClass: 'text-amber-700' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-blue-500', textClass: 'text-blue-700' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500', textClass: 'text-emerald-700' };
}
