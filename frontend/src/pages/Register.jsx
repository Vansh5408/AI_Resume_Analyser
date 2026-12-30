import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Briefcase,
  Target,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../services/api';
import {
  ROLES,
  LEVELS,
  getPasswordStrength,
  getUtf8ByteLength,
  isValidEmail,
  isWeakPassword,
} from '../constants/options';
import BrandMark from '../components/BrandMark';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import PageTransition from '../components/PageTransition';

const ONBOARDING_STEPS = [
  { num: '01', label: 'Create account & target track' },
  { num: '02', label: 'Scan PDF resume for 5-factor score' },
  { num: '03', label: 'Run tailored mock interviews' },
];

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const strength = getPasswordStrength(password);
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword && password.length >= 8;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim().replace(/\s+/g, ' ');
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      setError('Name, email, and password are required.');
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError('Name must be between 2 and 50 characters.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (getUtf8ByteLength(password) > 72) {
      setError('Password must be 72 bytes or fewer.');
      return;
    }
    if (isWeakPassword(password)) {
      setError(
        'Please choose a stronger password that is not commonly used or repeating a single character.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await register({
        name: trimmedName,
        email: trimmedEmail,
        password,
        targetRole: targetRole || undefined,
        experienceLevel: experienceLevel || undefined,
      });
      toast.success('Account created! Welcome to AI CareerForge.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Registration failed. Please try again.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition className="min-h-[calc(100vh-4rem)] bg-canvas text-ink grid lg:grid-cols-2">
      {/* Left Editorial Panel (Desktop) */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 xl:p-16 overflow-hidden aurora-bg bg-grid-pattern border-r border-subtle">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-brand/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 w-80 h-80 rounded-full bg-teal/15 blur-3xl"
        />

        {/* Brand */}
        <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-3">
            <BrandMark className="w-10 h-10" glow />
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-ink block leading-none">
                AI CareerForge
              </span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
                Career Studio
              </span>
            </div>
          </Link>
        </div>

        {/* Center Narrative + Reactive Preview Card */}
        <div className="relative z-10 max-w-md space-y-8 my-auto py-8">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass border border-subtle text-[11px] font-mono text-brand uppercase tracking-wider font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-teal" />
              Free Account · Instant Setup
            </span>
            <h2 className="font-display text-3xl xl:text-4xl font-extrabold tracking-[-0.03em] leading-[1.1] text-ink">
              Build your personalized{' '}
              <span className="gradient-text">interview &amp; ATS studio.</span>
            </h2>
            <p className="text-sm xl:text-base text-ink-2 leading-relaxed">
              Your target role and seniority calibrate interview questions and readiness analytics from day one.
            </p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="glass rounded-2xl p-5 border border-subtle shadow-2xl space-y-4"
            aria-hidden="true"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-teal font-semibold">
                  Workspace Preview
                </p>
                <p className="font-display text-sm font-bold text-ink truncate">
                  {targetRole || 'Full Stack Developer'}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/15 text-brand border border-brand/25 text-[10px] font-mono font-medium">
                    <Target className="w-2.5 h-2.5" />
                    {experienceLevel || 'Level optional'}
                  </span>
                </div>
              </div>
              <ScoreRing score={84} size={66} suffix="%" />
            </div>

            <div className="space-y-2 pt-3 border-t border-subtle">
              {ONBOARDING_STEPS.map((s) => (
                <div key={s.num} className="flex items-center gap-2.5 text-xs">
                  <span className="w-5 h-5 rounded-md bg-brand/15 text-brand font-mono text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                    {s.num}
                  </span>
                  <span className="text-ink-2">{s.label}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Footer note */}
        <div className="relative z-10 flex items-center gap-2 text-xs text-ink-muted">
          <ShieldCheck className="w-4 h-4 text-teal flex-shrink-0" />
          <span>No credit card required · Full data ownership &amp; export</span>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center px-5 sm:px-10 py-10 lg:py-14">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[460px]"
        >
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex flex-col items-center text-center mb-7">
            <Link to="/" className="mb-3">
              <BrandMark className="w-12 h-12" glow />
            </Link>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              AI CareerForge
            </span>
          </div>

          <div className="mb-6">
            <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-ink">
              Create your account
            </h1>
            <p className="text-sm text-ink-2 mt-1.5">
              Start analyzing resumes and practicing interviews in minutes.
            </p>
          </div>

          <ErrorBanner message={error} className="mb-5" />

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="register-name" className="block text-sm font-medium text-ink-2 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                  <input
                    id="register-name"
                    type="text"
                    autoComplete="name"
                    maxLength={50}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="input-field pl-10"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="register-email" className="block text-sm font-medium text-ink-2 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                  <input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="input-field pl-10"
                    disabled={loading}
                  />
                </div>
              </div>
            </div>

            {/* Target Role Select */}
            <div>
              <label htmlFor="register-role" className="block text-sm font-medium text-ink-2 mb-1.5">
                Target Role <span className="text-ink-muted font-normal text-xs">(optional)</span>
              </label>
              <div className="relative">
                <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                <select
                  id="register-role"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="input-field pl-10"
                  disabled={loading}
                >
                  <option value="">Select role...</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Experience Level Pill Selector */}
            <div>
              <span id="register-level-label" className="block text-sm font-medium text-ink-2 mb-1.5">
                Experience Level <span className="text-ink-muted font-normal text-xs">(optional)</span>
              </span>
              <div
                role="group"
                aria-labelledby="register-level-label"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                {LEVELS.map((level) => {
                  const active = experienceLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      disabled={loading}
                      aria-pressed={active}
                      onClick={() => setExperienceLevel(active ? '' : level)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-all text-center ${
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

            {/* Password + Strength Meter */}
            <div>
              <label htmlFor="register-password" className="block text-sm font-medium text-ink-2 mb-1.5">
                Password <span className="text-xs text-ink-muted font-normal">(min 8 characters)</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="input-field pl-10 pr-10"
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-1 rounded-lg transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {password && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="grid grid-cols-4 gap-1.5" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength.score}>
                    {[1, 2, 3, 4].map((step) => {
                      const filled = step <= strength.score;
                      return (
                        <div
                          key={step}
                          className="h-1.5 rounded-full bg-surface-2 overflow-hidden"
                        >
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
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-medium ${strength.textClass}`}>
                      Strength: {strength.label}
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">
                      {password.length >= 8 ? '8+ chars ✓' : `${8 - password.length} more chars`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label htmlFor="register-confirm" className="block text-sm font-medium text-ink-2 mb-1.5">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                <input
                  id="register-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={72}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="input-field pl-10 pr-10"
                  disabled={loading}
                />
                {passwordsMatch && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
              </div>
              {passwordsMismatch && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                  Passwords do not match yet.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold mt-2"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Creating account" />
                  Creating Account...
                </>
              ) : (
                <>
                  Create Account
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-center mt-6 text-sm text-ink-muted">
            Already have an account?{' '}
            <Link to="/login" className="text-brand font-semibold hover:underline">
              Sign In
            </Link>
          </p>
        </motion.div>
      </div>
    </PageTransition>
  );
}
