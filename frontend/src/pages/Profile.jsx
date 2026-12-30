import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  User,
  Lock,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
  LogOut,
  Palette,
  Sun,
  Moon,
  Calendar,
  Briefcase,
  Award,
  Check,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getApiErrorMessage } from '../services/api';
import {
  ROLES,
  LEVELS,
  formatDate,
  getPasswordStrength,
  getUtf8ByteLength,
  isWeakPassword,
} from '../constants/options';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import PageTransition from '../components/PageTransition';

function getInitials(name) {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ThemePreviewCard({ mode, active, onSelect }) {
  const isDarkPreview = mode === 'dark';

  return (
    <button
      type="button"
      onClick={() => onSelect(mode)}
      aria-pressed={active}
      className={`group text-left rounded-2xl p-3 border transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
        active
          ? 'border-brand ring-2 ring-brand/25 bg-brand/5 shadow-lg'
          : 'border-subtle hover:border-strong/60 bg-surface-2/40'
      }`}
    >
      {/* Miniature studio frame */}
      <div
        aria-hidden="true"
        className={`rounded-xl overflow-hidden border mb-3 h-28 flex ${
          isDarkPreview
            ? 'bg-[#07090F] border-white/10'
            : 'bg-[#F7F7FA] border-slate-200'
        }`}
      >
        {/* Mini sidebar */}
        <div
          className={`w-10 border-r p-2 flex flex-col gap-1.5 ${
            isDarkPreview ? 'bg-[#0D121F] border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          <span
            className={`w-4 h-4 rounded-md ${
              isDarkPreview ? 'bg-indigo-400/90' : 'bg-indigo-600'
            }`}
          />
          <span
            className={`h-1.5 w-full rounded-full mt-2 ${
              isDarkPreview ? 'bg-indigo-400/50' : 'bg-indigo-600/40'
            }`}
          />
          <span
            className={`h-1.5 w-4/5 rounded-full ${
              isDarkPreview ? 'bg-white/15' : 'bg-slate-200'
            }`}
          />
          <span
            className={`h-1.5 w-3/4 rounded-full ${
              isDarkPreview ? 'bg-white/15' : 'bg-slate-200'
            }`}
          />
        </div>

        {/* Mini content canvas */}
        <div className="flex-1 p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span
              className={`h-2 w-14 rounded-full ${
                isDarkPreview ? 'bg-white/25' : 'bg-slate-300'
              }`}
            />
            <span
              className={`h-2.5 w-5 rounded-full ${
                isDarkPreview ? 'bg-teal-400/50' : 'bg-teal-500/40'
              }`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 flex-1">
            <div
              className={`col-span-2 rounded-lg border p-2 flex flex-col justify-between ${
                isDarkPreview ? 'bg-[#0D121F] border-white/10' : 'bg-white border-slate-200'
              }`}
            >
              <span
                className={`h-1.5 w-10 rounded-full ${
                  isDarkPreview ? 'bg-white/20' : 'bg-slate-300'
                }`}
              />
              <div className="flex items-end gap-1 h-7">
                {[40, 68, 52, 85, 96].map((h, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-sm ${
                      i >= 3
                        ? isDarkPreview
                          ? 'bg-teal-400/80'
                          : 'bg-teal-500'
                        : isDarkPreview
                        ? 'bg-indigo-400/60'
                        : 'bg-indigo-500/70'
                    }`}
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>
            <div
              className={`rounded-lg border p-2 flex items-center justify-center ${
                isDarkPreview ? 'bg-[#0D121F] border-white/10' : 'bg-white border-slate-200'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-full border-[3px] ${
                  isDarkPreview
                    ? 'border-indigo-400 border-r-teal-400'
                    : 'border-indigo-600 border-r-teal-500'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Label row */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          {isDarkPreview ? (
            <Moon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-brand' : 'text-ink-muted'}`} />
          ) : (
            <Sun className={`w-4 h-4 flex-shrink-0 ${active ? 'text-brand' : 'text-ink-muted'}`} />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink truncate">
              {isDarkPreview ? 'Obsidian Dark' : 'Porcelain Light'}
            </p>
            <p className="text-[11px] font-mono text-ink-muted truncate">
              {isDarkPreview ? '#07090F · Iris + Teal' : '#F7F7FA · High contrast'}
            </p>
          </div>
        </div>
        <span
          className={`w-5 h-5 rounded-full flex items-center justify-center border flex-shrink-0 transition-colors ${
            active
              ? 'bg-brand border-brand text-white'
              : 'border-strong/50 text-transparent'
          }`}
        >
          <Check className="w-3 h-3" />
        </span>
      </div>
    </button>
  );
}

export default function Profile() {
  const { user, updateProfile, changePassword, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [targetRole, setTargetRole] = useState(user?.targetRole || '');
  const [experienceLevel, setExperienceLevel] = useState(user?.experienceLevel || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setTargetRole(user?.targetRole || '');
    setExperienceLevel(user?.experienceLevel || '');
  }, [user]);

  const strength = getPasswordStrength(newPassword);
  const newPasswordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const newPasswordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword && newPassword.length >= 8;

  const completion = useMemo(() => {
    const items = [
      { label: 'Full name', done: Boolean(user?.name?.trim()) },
      { label: 'Email address', done: Boolean(user?.email?.trim()) },
      { label: 'Target role', done: Boolean(user?.targetRole) },
      { label: 'Experience level', done: Boolean(user?.experienceLevel) },
    ];
    const doneCount = items.filter((item) => item.done).length;
    return { items, percent: Math.round((doneCount / items.length) * 100), doneCount, total: items.length };
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError('');
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setProfileError('Name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        name: trimmedName,
        targetRole: targetRole || '',
        experienceLevel: experienceLevel || '',
      });
      toast.success('Profile updated!');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to update profile.');
      setProfileError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (!currentPassword || !newPassword) {
      setPasswordError('Please enter both your current and new password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (getUtf8ByteLength(newPassword) > 72) {
      setPasswordError('New password must be 72 bytes or fewer.');
      return;
    }
    if (isWeakPassword(newPassword)) {
      setPasswordError(
        'Please choose a stronger password that is not commonly used or repeating a single character.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated. Other active sessions have been signed out.');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to change password.');
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleThemeSelect = (nextTheme) => {
    if (nextTheme === theme) return;
    setTheme(nextTheme);
    toast.success(`Switched to ${nextTheme === 'dark' ? 'Obsidian Dark' : 'Porcelain Light'}`);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      toast.success('Signed out safely.');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const initials = getInitials(user?.name);

  return (
    <PageTransition className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Studio Header */}
      <div className="mb-8">
        <p className="font-mono text-[11px] uppercase tracking-widest text-brand font-semibold mb-1">
          Account Settings
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-ink">
          Profile &amp; Preferences
        </h1>
        <p className="text-sm text-ink-2 mt-1">
          Customize your career target, workspace theme, security settings, and active session.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Summary Rail */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-5">
          <div className="surface-card rounded-2xl overflow-hidden border border-subtle">
            {/* Subtle gradient banner */}
            <div
              aria-hidden="true"
              className="h-20 aurora-bg bg-grid-pattern border-b border-subtle"
            />

            <div className="px-6 pb-6 -mt-9">
              {/* Geometric Monogram Avatar */}
              <div className="w-[72px] h-[72px] rounded-2xl bg-gradient-to-br from-brand to-teal p-[2px] shadow-lg mb-4">
                <div className="w-full h-full rounded-[14px] bg-surface flex items-center justify-center relative overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-br from-brand/15 via-transparent to-teal/15"
                  />
                  <span className="relative font-display text-2xl font-extrabold tracking-tight text-ink">
                    {initials}
                  </span>
                </div>
              </div>

              <h2 className="font-display text-xl font-bold text-ink truncate">
                {user?.name || 'Your Account'}
              </h2>
              <p className="text-sm text-ink-2 truncate mt-0.5">{user?.email}</p>

              {/* Role & Level Pills */}
              <div className="flex flex-wrap gap-2 mt-4">
                {user?.targetRole ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand/15 text-brand border border-brand/25 text-xs font-medium">
                    <Briefcase className="w-3 h-3" />
                    {user.targetRole}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-surface-2 text-ink-muted border border-subtle text-xs">
                    No target role
                  </span>
                )}
                {user?.experienceLevel && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal/15 text-teal border border-teal/25 text-xs font-medium">
                    <Award className="w-3 h-3" />
                    {user.experienceLevel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-ink-muted mt-4 pt-4 border-t border-subtle">
                <Calendar className="w-3.5 h-3.5" />
                <span>Member since {formatDate(user?.createdAt)}</span>
              </div>

              {/* Profile Completion Meter */}
              <div className="mt-5 pt-4 border-t border-subtle space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">Profile completion</span>
                  <span className="font-mono font-bold text-brand tabular-nums">
                    {completion.percent}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${completion.percent}%` }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full bg-gradient-to-r from-brand to-teal"
                  />
                </div>
                <ul className="grid grid-cols-2 gap-1.5 pt-1">
                  {completion.items.map((item) => (
                    <li
                      key={item.label}
                      className={`flex items-center gap-1.5 text-[11px] ${
                        item.done ? 'text-ink-2' : 'text-ink-muted'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full flex items-center justify-center flex-shrink-0 ${
                          item.done
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-surface-2 text-ink-muted'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Quick section navigation (desktop) */}
          <nav
            aria-label="Settings sections"
            className="hidden lg:block surface-card rounded-2xl p-2 border border-subtle"
          >
            {[
              { href: '#profile-identity', icon: User, label: 'Identity & Target' },
              { href: '#profile-appearance', icon: Palette, label: 'Appearance' },
              { href: '#profile-security', icon: ShieldCheck, label: 'Security & Password' },
              { href: '#profile-session', icon: LogOut, label: 'Session & Logout' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors"
                >
                  <Icon className="w-4 h-4 text-ink-muted" />
                  {item.label}
                </a>
              );
            })}
          </nav>
        </aside>

        {/* Right Modular Settings Cards */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Identity & Career Target */}
          <section
            id="profile-identity"
            className="surface-card rounded-2xl p-6 sm:p-7 border border-subtle scroll-mt-24"
          >
            <div className="flex items-start gap-3 mb-6">
              <div className="w-9 h-9 rounded-xl bg-brand/15 text-brand border border-brand/25 flex items-center justify-center flex-shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-ink">Identity &amp; Career Target</h2>
                <p className="text-xs text-ink-2 mt-0.5">
                  Pre-fills your default track in the Interview Simulator and analytics filters.
                </p>
              </div>
            </div>

            <ErrorBanner message={profileError} className="mb-5" />

            <form onSubmit={handleSaveProfile} noValidate className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="profile-name" className="block text-sm font-medium text-ink-2 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    autoComplete="name"
                    maxLength={50}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input-field"
                    disabled={savingProfile}
                  />
                </div>

                <div>
                  <label htmlFor="profile-email-readonly" className="block text-sm font-medium text-ink-2 mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                    <input
                      id="profile-email-readonly"
                      type="email"
                      value={user?.email || ''}
                      readOnly
                      disabled
                      className="input-field pl-10 opacity-70 cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="profile-role" className="block text-sm font-medium text-ink-2 mb-1.5">
                  Target Role
                </label>
                <div className="relative">
                  <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                  <select
                    id="profile-role"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="input-field pl-10"
                    disabled={savingProfile}
                  >
                    <option value="">No preference set</option>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span id="profile-level-label" className="text-sm font-medium text-ink-2">
                    Experience Level
                  </span>
                  {experienceLevel && (
                    <button
                      type="button"
                      onClick={() => setExperienceLevel('')}
                      disabled={savingProfile}
                      className="text-xs text-ink-muted hover:text-ink transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div
                  role="group"
                  aria-labelledby="profile-level-label"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {LEVELS.map((level) => {
                    const active = experienceLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        disabled={savingProfile}
                        aria-pressed={active}
                        onClick={() => setExperienceLevel(active ? '' : level)}
                        className={`px-3 py-2.5 rounded-xl text-xs font-medium border transition-all text-center ${
                          active
                            ? 'bg-brand/15 text-brand border-brand/45 shadow-sm ring-1 ring-brand/20'
                            : 'bg-surface-2/60 text-ink-2 border-subtle hover:border-strong/50 hover:text-ink'
                        } disabled:opacity-50`}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn-primary inline-flex items-center justify-center gap-2 px-6"
                >
                  {savingProfile ? (
                    <>
                      <Spinner size="sm" light label="Saving profile" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Save Changes
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* 2. Appearance Theme Switcher */}
          <section
            id="profile-appearance"
            className="surface-card rounded-2xl p-6 sm:p-7 border border-subtle scroll-mt-24"
          >
            <div className="flex items-start gap-3 mb-5">
              <div className="w-9 h-9 rounded-xl bg-teal/15 text-teal border border-teal/25 flex items-center justify-center flex-shrink-0">
                <Palette className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-ink">Appearance</h2>
                <p className="text-xs text-ink-2 mt-0.5">
                  Choose your studio theme. Analytics charts, rings, and glass surfaces adapt instantly.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <ThemePreviewCard
                mode="dark"
                active={theme === 'dark'}
                onSelect={handleThemeSelect}
              />
              <ThemePreviewCard
                mode="light"
                active={theme === 'light'}
                onSelect={handleThemeSelect}
              />
            </div>
          </section>

          {/* 3. Security & Password */}
          <section
            id="profile-security"
            className="surface-card rounded-2xl p-6 sm:p-7 border border-subtle scroll-mt-24"
          >
            <div className="flex items-start gap-3 mb-6">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-ink">Security &amp; Password</h2>
                <p className="text-xs text-ink-2 mt-0.5">
                  Updating your password immediately invalidates all sessions on other devices.
                </p>
              </div>
            </div>

            <ErrorBanner message={passwordError} className="mb-5" />

            <form onSubmit={handleChangePassword} noValidate className="space-y-4">
              <div>
                <label htmlFor="current-password" className="block text-sm font-medium text-ink-2 mb-1.5">
                  Current Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                  <input
                    id="current-password"
                    type={showCurrentPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    maxLength={128}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="input-field pl-10 pr-10"
                    disabled={savingPassword}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-1 rounded-lg transition-colors"
                    aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                  >
                    {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="new-password" className="block text-sm font-medium text-ink-2 mb-1.5">
                    New Password <span className="text-xs text-ink-muted font-normal">(min 8 chars)</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                    <input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={72}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password"
                      className="input-field pl-10 pr-10"
                      disabled={savingPassword}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-1 rounded-lg transition-colors"
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="confirm-new-password" className="block text-sm font-medium text-ink-2 mb-1.5">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                    <input
                      id="confirm-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={72}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="input-field pl-10 pr-10"
                      disabled={savingPassword}
                    />
                    {newPasswordsMatch && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>
                  {newPasswordsMismatch && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                      New passwords do not match yet.
                    </p>
                  )}
                </div>
              </div>

              {newPassword && (
                <div className="space-y-1.5">
                  <div
                    className="grid grid-cols-4 gap-1.5"
                    role="meter"
                    aria-label="New password strength"
                    aria-valuemin={0}
                    aria-valuemax={4}
                    aria-valuenow={strength.score}
                  >
                    {[1, 2, 3, 4].map((step) => {
                      const filled = step <= strength.score;
                      return (
                        <div key={step} className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: filled ? 1 : 0 }}
                            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                            className={`h-full origin-left rounded-full ${filled ? strength.color : ''}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <p className={`text-xs font-medium ${strength.textClass}`}>
                    Strength: {strength.label}
                  </p>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="btn-success inline-flex items-center justify-center gap-2 px-6"
                >
                  {savingPassword ? (
                    <>
                      <Spinner size="sm" light label="Updating password" />
                      Updating Password...
                    </>
                  ) : (
                    'Update Password'
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* 4. Session & Logout */}
          <section
            id="profile-session"
            className="surface-card rounded-2xl p-6 sm:p-7 border border-subtle scroll-mt-24"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25 flex items-center justify-center flex-shrink-0">
                  <LogOut className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-ink">Session &amp; Sign Out</h2>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[10px] font-mono uppercase tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-ink-2 mt-1 max-w-md">
                    Sign out of your account on this device. Your saved resume analyses, cover letters, and interview history stay safely stored.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="btn-danger inline-flex items-center justify-center gap-2 px-5 flex-shrink-0"
              >
                {loggingOut ? (
                  <>
                    <Spinner size="sm" light label="Signing out" />
                    Signing Out...
                  </>
                ) : (
                  <>
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
    </PageTransition>
  );
}
