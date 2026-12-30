import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  Mic,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../services/api';
import { WORKSPACE_PREFIXES } from '../constants/options';
import BrandMark from '../components/BrandMark';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import PageTransition from '../components/PageTransition';

const CAPABILITY_PILLS = [
  '5-Factor ATS Engine',
  'Live Re-Scoring',
  'Voice Mock Studio',
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const rawFrom = location.state?.from?.pathname;
  const isSafeReturnPath =
    typeof rawFrom === 'string' &&
    rawFrom.startsWith('/') &&
    !rawFrom.startsWith('//') &&
    !rawFrom.includes('\\') &&
    !/[\u0000-\u001f\u007f]/.test(rawFrom) &&
    WORKSPACE_PREFIXES.some((prefix) => rawFrom === prefix || rawFrom.startsWith(`${prefix}/`));
  const returnTo = isSafeReturnPath ? rawFrom : '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await login(trimmedEmail, password);
      toast.success('Welcome back!');
      navigate(returnTo, { replace: true });
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Invalid email or password.');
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
          className="pointer-events-none absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-brand/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/4 -right-24 w-72 h-72 rounded-full bg-teal/15 blur-3xl"
        />

        {/* Brand */}
        <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-3 group">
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

        {/* Center Narrative + Floating Glass Telemetry Card */}
        <div className="relative z-10 max-w-md space-y-8 my-auto py-8">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass border border-subtle text-[11px] font-mono text-teal uppercase tracking-wider font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-brand" />
              Precision Prep Workspace
            </span>
            <h2 className="font-display text-3xl xl:text-4xl font-extrabold tracking-[-0.03em] leading-[1.1] text-ink">
              Turn every application into a{' '}
              <span className="gradient-text">measurable edge.</span>
            </h2>
            <p className="text-sm xl:text-base text-ink-2 leading-relaxed">
              Pick up right where you left off with saved resume versions, enhanced bullet diffs, and tailored mock interviews.
            </p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="glass rounded-2xl p-5 border border-subtle shadow-2xl space-y-4"
            aria-hidden="true"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <ScoreRing score={88} size={68} suffix="%" />
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-brand font-semibold">
                    Live Telemetry
                  </p>
                  <p className="font-display text-sm font-bold text-ink">Career Readiness</p>
                  <p className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                    <TrendingUp className="w-3 h-3" />
                    +16 pts this month
                  </p>
                </div>
              </div>
              <span className="w-9 h-9 rounded-xl bg-teal/15 text-teal border border-teal/25 flex items-center justify-center flex-shrink-0">
                <Mic className="w-4 h-4" />
              </span>
            </div>

            <div className="pt-3 border-t border-subtle flex flex-wrap gap-1.5">
              {CAPABILITY_PILLS.map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-2/80 border border-subtle text-[11px] font-medium text-ink-2"
                >
                  <CheckCircle2 className="w-3 h-3 text-teal" />
                  {pill}
                </span>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Footer note */}
        <div className="relative z-10 flex items-center gap-2 text-xs text-ink-muted">
          <ShieldCheck className="w-4 h-4 text-teal flex-shrink-0" />
          <span>Encrypted session tokens · Automatic heuristic fallback always enabled</span>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center px-5 sm:px-10 py-12 lg:py-16">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[420px]"
        >
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex flex-col items-center text-center mb-8">
            <Link to="/" className="mb-4">
              <BrandMark className="w-12 h-12" glow />
            </Link>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              AI CareerForge
            </span>
          </div>

          <div className="mb-7">
            <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-ink">
              Welcome back
            </h1>
            <p className="text-sm text-ink-2 mt-1.5">
              Sign in to continue your resume &amp; interview prep.
            </p>
          </div>

          <ErrorBanner message={error} className="mb-5" />

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-ink-2 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                <input
                  id="login-email"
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

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-ink-2 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Signing in" />
                  Signing In...
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-center mt-7 text-sm text-ink-muted">
            Don&apos;t have an account?{' '}
            <Link to="/register" className="text-brand font-semibold hover:underline">
              Create one
            </Link>
          </p>
        </motion.div>
      </div>
    </PageTransition>
  );
}
