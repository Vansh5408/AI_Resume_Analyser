import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Sparkles,
  FileText,
  Mic,
  BarChart3,
  ShieldCheck,
  Compass,
  CheckCircle2,
  Cpu,
  Upload,
  Wand2,
  Check,
  X,
  TrendingUp,
  Layers,
  Zap,
  MessageSquare,
  GitCompare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandMark from '../components/BrandMark';
import ScoreRing from '../components/ScoreRing';
import SpotlightCard from '../components/SpotlightCard';
import SegmentedControl from '../components/SegmentedControl';
import AnimatedNumber from '../components/AnimatedNumber';
import PageTransition from '../components/PageTransition';

const STUDIO_TABS = [
  { value: 'ats', label: 'ATS Audit', icon: FileText },
  { value: 'enhancer', label: 'AI Diff', icon: GitCompare },
  { value: 'interview', label: 'Mock Eval', icon: Mic },
];

const ATS_FACTORS = [
  { label: 'Keyword Match', value: 88, color: 'bg-emerald-500' },
  { label: 'Formatting & Readability', value: 92, color: 'bg-brand' },
  { label: 'Required Sections', value: 100, color: 'bg-teal' },
  { label: 'Action Verbs & Impact', value: 76, color: 'bg-indigo-500' },
  { label: 'Length & Density', value: 84, color: 'bg-sky-500' },
];

const DIFF_SAMPLES = [
  {
    id: 'perf',
    label: 'Performance Bullet',
    before: 'Worked on improving page load speed and frontend performance for dashboard pages.',
    after: 'Reduced dashboard LCP by 41% (3.4s → 2.0s) via route-level code splitting, memoized selectors, and image optimization.',
    delta: '+9 pts impact',
    tag: 'Quantified metric',
  },
  {
    id: 'lead',
    label: 'Leadership Bullet',
    before: 'Helped the team build reusable UI components and reviewed pull requests.',
    after: 'Architected a 28-component accessible design system adopted across 4 squads, cutting UI regression bugs by 52%.',
    delta: '+6 pts clarity',
    tag: 'Strong verb',
  },
];

const INTERVIEW_AXES = [
  { label: 'Accuracy', score: 8.6 },
  { label: 'Clarity', score: 9.1 },
  { label: 'Confidence', score: 8.0 },
  { label: 'Completeness', score: 8.4 },
  { label: 'Depth', score: 8.8 },
];

const STATS = [
  { value: 5, suffix: '-Factor', label: 'ATS scoring engine', note: 'Live re-scoring included' },
  { value: 8, suffix: ' Tracks', label: 'Dedicated target roles', note: 'From Frontend to PM' },
  { value: 5, suffix: '-Axis', label: 'Interview rubric', note: 'Scored with feedback' },
  { value: 100, suffix: '%', label: 'Always available', note: 'Smart heuristic fallback' },
];

const ROLE_CHIPS = [
  'Frontend',
  'Backend',
  'Full Stack',
  'Data Science',
  'DevOps',
  'Mobile',
  'UI/UX',
  'Product Mgr',
];

const STEPS = [
  {
    step: '01',
    icon: Upload,
    tag: 'PDF · Up to 5MB',
    title: 'Upload Resume & Target JD',
    desc: 'Drop your PDF resume alongside any job description to receive an instant 5-factor ATS breakdown and keyword gap list.',
  },
  {
    step: '02',
    icon: Wand2,
    tag: 'Live Delta Tracking',
    title: 'Enhance, Re-Score & Draft',
    desc: 'Apply AI-enhanced bullet diffs, paste revisions to verify your score jump in real time, and generate a tailored cover letter.',
  },
  {
    step: '03',
    icon: Mic,
    tag: 'Voice or Text Studio',
    title: 'Interview & Track Readiness',
    desc: 'Run timed mock interviews grounded in your resume gaps and watch your readiness trend rise across unified analytics.',
  },
];

const WAVE_BARS = [0.35, 0.72, 0.55, 0.95, 0.65, 0.88, 0.42, 0.78, 0.6, 0.9, 0.48, 0.7];

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] },
  }),
};

function MiniWaveform() {
  return (
    <div className="flex items-end gap-[3px] h-7" aria-hidden="true">
      {WAVE_BARS.map((peak, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-gradient-to-t from-brand to-teal"
          animate={{
            height: [`${Math.max(20, Math.round(peak * 35))}%`, `${Math.round(peak * 100)}%`, `${Math.max(22, Math.round(peak * 45))}%`],
            opacity: [0.65, 1, 0.7],
          }}
          transition={{
            duration: 1.4 + (i % 4) * 0.22,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: i * 0.08,
          }}
        />
      ))}
    </div>
  );
}

function ProductStudioPreview() {
  const [activeTab, setActiveTab] = useState('ats');
  const [diffIdx, setDiffIdx] = useState(0);

  const currentDiff = DIFF_SAMPLES[diffIdx];

  return (
    <div
      className="relative"
      aria-label="Interactive product studio preview"
    >
      {/* Subtle halo glow behind window */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[28px] bg-gradient-to-tr from-brand/20 via-transparent to-teal/20 blur-2xl opacity-70 dark:opacity-80"
      />

      <div className="relative surface-card rounded-2xl border border-subtle shadow-2xl overflow-hidden">
        {/* Top window bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-subtle bg-surface-2/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/75" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/75" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/75" />
            </span>
            <span className="ml-2 font-mono text-[11px] text-ink-muted truncate">
              Senior_Frontend_Resume.pdf
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-medium uppercase tracking-wider bg-teal/15 text-teal border border-teal/25 flex-shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-teal animate-pulse" />
            Interactive
          </span>
        </div>

        {/* Mode switcher */}
        <div className="px-4 pt-4">
          <SegmentedControl
            options={STUDIO_TABS}
            value={activeTab}
            onChange={setActiveTab}
            layoutId="landing-studio-tab"
            size="sm"
            fullWidth
            ariaLabel="Product studio preview modes"
          />
        </div>

        {/* Tab body */}
        <div className="p-4 sm:p-5 min-h-[340px] flex flex-col justify-between">
          <AnimatePresence mode="wait">
            {activeTab === 'ats' && (
              <motion.div
                key="ats"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-brand font-semibold">
                      5-Factor ATS Audit
                    </p>
                    <p className="text-sm font-semibold text-ink">Target: Senior Frontend Engineer</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-mono font-semibold tabular-nums">
                    <TrendingUp className="w-3.5 h-3.5" />
                    +14 pts
                  </span>
                </div>

                <div className="flex items-center justify-around py-3 px-2 rounded-xl bg-surface-2/70 border border-subtle">
                  <ScoreRing score={86} size={92} suffix="%" label="ATS Score" />
                  <div className="h-14 w-px bg-subtle" aria-hidden="true" />
                  <ScoreRing score={82} size={92} suffix="%" label="Readiness" />
                </div>

                <div className="space-y-2.5">
                  {ATS_FACTORS.map((factor, idx) => (
                    <div key={factor.label}>
                      <div className="flex justify-between items-center text-[11px] mb-1">
                        <span className="text-ink-2 font-medium">{factor.label}</span>
                        <span className="font-mono font-semibold text-ink tabular-nums">{factor.value}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${factor.value}%` }}
                          transition={{ duration: 0.65, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                          className={`h-full rounded-full ${factor.color}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['React', 'TypeScript', 'REST APIs', 'Testing'].map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-medium"
                    >
                      <Check className="w-3 h-3" />
                      {kw}
                    </span>
                  ))}
                  {['GraphQL', 'Playwright'].map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-[11px] font-medium"
                    >
                      <X className="w-3 h-3" />
                      {kw}
                    </span>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'enhancer' && (
              <motion.div
                key="enhancer"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-brand font-semibold">
                      AI Bullet Diff Enhancer
                    </p>
                    <p className="text-sm font-semibold text-ink">Side-by-side impact rewrites</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-brand/15 text-brand border border-brand/25 text-[11px] font-mono font-semibold">
                    {currentDiff.delta}
                  </span>
                </div>

                {/* Inner bullet switcher */}
                <div className="flex gap-2">
                  {DIFF_SAMPLES.map((sample, i) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => setDiffIdx(i)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                        diffIdx === i
                          ? 'bg-brand/15 text-brand border-brand/35'
                          : 'bg-surface-2/60 text-ink-muted border-subtle hover:text-ink'
                      }`}
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5 font-mono text-[12px] leading-relaxed">
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                        − Original Draft
                      </span>
                      <span className="text-[10px] text-ink-muted">Passive</span>
                    </div>
                    <p className="text-ink-2 line-through decoration-rose-500/50">{currentDiff.before}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        + Enhanced Impact
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        {currentDiff.tag}
                      </span>
                    </div>
                    <p className="text-ink">{currentDiff.after}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 px-3 py-2.5 rounded-xl bg-surface-2/70 border border-subtle text-xs">
                  <span className="text-ink-2 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand" />
                    Re-score after paste
                  </span>
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    72% <span className="text-ink-muted">→</span>{' '}
                    <span className="text-emerald-600 dark:text-emerald-400">86%</span>
                  </span>
                </div>
              </motion.div>
            )}

            {activeTab === 'interview' && (
              <motion.div
                key="interview"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-teal font-semibold">
                      Mock Interview Eval
                    </p>
                    <p className="text-sm font-semibold text-ink">Q2 of 5 · Technical Focus</p>
                  </div>
                  <div className="px-2.5 py-1 rounded-full bg-teal/15 text-teal border border-teal/25 font-mono text-xs font-semibold tabular-nums">
                    8.6 / 10
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-2/75 border border-subtle">
                  <p className="text-[13px] font-medium text-ink leading-snug">
                    &ldquo;How do you isolate and eliminate unnecessary re-renders in a data-heavy React dashboard?&rdquo;
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-brand/15 text-brand flex items-center justify-center">
                        <Mic className="w-3.5 h-3.5" />
                      </span>
                      <MiniWaveform />
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted tabular-nums">01:14 recorded</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {INTERVIEW_AXES.map((axis, idx) => (
                    <div key={axis.label} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                      <span className="col-span-4 text-ink-2 font-medium">{axis.label}</span>
                      <div className="col-span-6 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${axis.score * 10}%` }}
                          transition={{ duration: 0.6, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-gradient-to-r from-brand to-teal"
                        />
                      </div>
                      <span className="col-span-2 text-right font-mono font-semibold text-ink tabular-nums">
                        {axis.score.toFixed(1)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-[11px] text-ink-2">
                  <MessageSquare className="w-3.5 h-3.5 text-brand flex-shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-ink">Tip:</strong> Mention React Profiler flamegraphs and measurable commit times to strengthen depth.
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { isAuthenticated } = useAuth();

  return (
    <PageTransition className="bg-canvas text-ink">
      {/* HERO */}
      <section className="relative overflow-hidden aurora-bg bg-grid-pattern border-b border-subtle">
        {/* Bottom soft fade to canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-canvas to-transparent"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 lg:pt-24 pb-16 sm:pb-24">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-6 text-center lg:text-left">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="inline-flex items-center gap-2 mb-6 px-3.5 py-1.5 rounded-full glass border border-subtle text-xs font-medium text-ink-2"
              >
                <span className="w-2 h-2 rounded-full bg-teal animate-pulse" />
                <Sparkles className="w-3.5 h-3.5 text-brand" />
                <span>AI-Powered · Smart Heuristic Fallback</span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                className="font-display text-4xl sm:text-5xl xl:text-[3.85rem] font-extrabold tracking-[-0.035em] leading-[1.06] text-ink mb-6"
              >
                Engineer a resume that{' '}
                <span className="gradient-text">passes ATS</span> &amp; aces every interview.
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.11, ease: [0.22, 1, 0.36, 1] }}
                className="text-base sm:text-lg text-ink-2 leading-relaxed max-w-xl mx-auto lg:mx-0 mb-8"
              >
                Score your resume against real job descriptions, test bullet diffs with live re-scoring, run voice-enabled mock interviews grounded in your gaps, and track career readiness in one workspace.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.17, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col sm:flex-row gap-3 justify-center lg:justify-start"
              >
                {isAuthenticated ? (
                  <>
                    <Link
                      to="/dashboard"
                      className="btn-primary inline-flex items-center justify-center gap-2 py-3 px-7 text-sm sm:text-base"
                    >
                      Open Dashboard
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <a
                      href="#features"
                      className="btn-secondary inline-flex items-center justify-center gap-2 py-3 px-6 text-sm sm:text-base"
                    >
                      Explore Platform
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="btn-primary inline-flex items-center justify-center gap-2 py-3 px-7 text-sm sm:text-base"
                    >
                      Get Started Free
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      to="/login"
                      className="btn-secondary inline-flex items-center justify-center gap-2 py-3 px-6 text-sm sm:text-base"
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.25 }}
                className="mt-8 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-ink-muted"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal" />
                  5-factor ATS engine
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal" />
                  Voice &amp; text mock studio
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal" />
                  Zero-downtime fallback
                </span>
              </motion.div>
            </div>

            {/* Interactive Product Studio Preview */}
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6"
            >
              <ProductStudioPreview />
            </motion.div>
          </div>
        </div>
      </section>

      {/* STATS STRIP */}
      <section className="relative py-10 sm:py-12 border-b border-subtle bg-surface/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            {STATS.map((stat, i) => (
              <motion.div
                key={stat.label}
                variants={fadeUp}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.3 }}
                custom={i}
                className="text-center lg:text-left lg:pl-6 lg:first:pl-0 lg:border-l lg:first:border-l-0 border-subtle"
              >
                <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
                  <AnimatedNumber value={stat.value} suffix={stat.suffix} className="tabular-nums" />
                </div>
                <p className="text-sm font-semibold text-ink-2 mt-1">{stat.label}</p>
                <p className="text-xs text-ink-muted font-mono mt-0.5">{stat.note}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ASYMMETRIC BENTO FEATURE GRID */}
      <section id="features" className="py-20 sm:py-24 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center mb-14">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand/10 border border-brand/20 text-brand text-xs font-mono uppercase tracking-wider font-semibold mb-4">
              <Layers className="w-3.5 h-3.5" />
              Platform Capabilities
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] text-ink mb-4">
              Everything you need to{' '}
              <span className="gradient-text">land your next role</span>
            </h2>
            <p className="text-base text-ink-2 leading-relaxed">
              Every upload, edit, and interview feeds into a single measurable readiness score — built for clarity, not fluff.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
            {/* 1. 5-Factor ATS Analyzer (wide) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={0}
              className="md:col-span-4"
            >
              <SpotlightCard className="h-full p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-brand/15 text-brand border border-brand/25 flex items-center justify-center mb-4">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-ink mb-2">
                    5-Factor ATS Resume Analyzer
                  </h3>
                  <p className="text-sm text-ink-2 leading-relaxed max-w-xl">
                    Score PDFs on keyword match, formatting, required sections, action verbs, and density — then paste edits to watch your score delta update live.
                  </p>
                </div>

                {/* Embedded miniature visual */}
                <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-xl bg-surface-2/70 border border-subtle">
                  <div className="space-y-2">
                    {[
                      { name: 'Keywords', v: 88, c: 'bg-emerald-500' },
                      { name: 'Formatting', v: 92, c: 'bg-brand' },
                      { name: 'Impact Verbs', v: 76, c: 'bg-teal' },
                    ].map((row) => (
                      <div key={row.name} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-ink-2">{row.name}</span>
                          <span className="font-mono text-ink tabular-nums">{row.v}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-canvas/60 overflow-hidden">
                          <div className={`h-full rounded-full ${row.c}`} style={{ width: `${row.v}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {['TypeScript', 'Node.js', 'REST', 'SQL'].map((k) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                        >
                          ✓ {k}
                        </span>
                      ))}
                      {['Docker', 'Redis'].map((k) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                        >
                          + {k}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono pt-2 border-t border-subtle">
                      <span className="text-ink-muted">Live Re-Score</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+14 pts</span>
                    </div>
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>

            {/* 2. Role & Level Tracks (narrow) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={1}
              className="md:col-span-2"
            >
              <SpotlightCard className="h-full p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-teal/15 text-teal border border-teal/25 flex items-center justify-center mb-4">
                    <Compass className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink mb-2">
                    Role &amp; Level Tracks
                  </h3>
                  <p className="text-sm text-ink-2 leading-relaxed">
                    Tailored rubrics calibrated across 8 disciplines and 4 seniority levels.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ROLE_CHIPS.map((role, idx) => (
                    <span
                      key={role}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                        idx === 0
                          ? 'bg-brand/15 text-brand border-brand/30'
                          : 'bg-surface-2/80 text-ink-2 border-subtle'
                      }`}
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </SpotlightCard>
            </motion.div>

            {/* 3. AI Enhancer & Cover Letters (half) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={2}
              className="md:col-span-3"
            >
              <SpotlightCard className="h-full p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-brand/15 text-brand border border-brand/25 flex items-center justify-center mb-4">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-ink mb-2">
                    AI Enhancer &amp; Cover Letters
                  </h3>
                  <p className="text-sm text-ink-2 leading-relaxed">
                    Generate side-by-side bullet rewrites and tone-controlled cover letters saved right alongside every analysis.
                  </p>
                </div>

                <div className="space-y-2 p-3.5 rounded-xl bg-surface-2/70 border border-subtle font-mono text-[11px]">
                  <p className="text-rose-600 dark:text-rose-400 line-through opacity-85 truncate">
                    − Responsible for backend API endpoints
                  </p>
                  <p className="text-emerald-700 dark:text-emerald-400 truncate">
                    + Built 14 REST APIs handling 1.2M req/day at 48ms p95
                  </p>
                  <div className="flex items-center gap-1.5 pt-2 border-t border-subtle">
                    {['Professional', 'Enthusiastic', 'Concise'].map((t, i) => (
                      <span
                        key={t}
                        className={`px-2 py-0.5 rounded text-[10px] ${
                          i === 0 ? 'bg-brand/15 text-brand font-semibold' : 'bg-canvas/50 text-ink-muted'
                        }`}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>

            {/* 4. Resume-Tailored Mock Interviews (half) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={3}
              className="md:col-span-3"
            >
              <SpotlightCard className="h-full p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-teal/15 text-teal border border-teal/25 flex items-center justify-center mb-4">
                    <Mic className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-ink mb-2">
                    Resume-Tailored Mock Interviews
                  </h3>
                  <p className="text-sm text-ink-2 leading-relaxed">
                    Practice technical, behavioral, or mixed sessions with voice dictation and feedback grounded in your resume gaps.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-surface-2/70 border border-subtle">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-teal/15 text-teal border border-teal/25 flex items-center justify-center flex-shrink-0">
                      <Mic className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <MiniWaveform />
                      <p className="text-[11px] font-mono text-ink-muted mt-1 truncate">
                        Live transcript capture
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="font-mono text-lg font-bold text-ink tabular-nums leading-none">8.6</p>
                    <p className="text-[10px] font-mono text-teal mt-1">5-axis avg</p>
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>

            {/* 5. Always-On Smart Fallback (narrow) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={4}
              className="md:col-span-2"
            >
              <SpotlightCard className="h-full p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center mb-4">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink mb-2">
                    Always-On Fallback
                  </h3>
                  <p className="text-sm text-ink-2 leading-relaxed">
                    Deterministic heuristic scoring kicks in automatically whenever live AI is unavailable.
                  </p>
                </div>

                <div className="space-y-2 text-[11px] font-mono">
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-brand/10 border border-brand/20 text-brand">
                    <span>AI Model</span>
                    <span className="w-2 h-2 rounded-full bg-brand" />
                  </div>
                  <div className="flex items-center justify-center text-ink-muted text-[10px]">
                    auto-failover ↓
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                    <span>Heuristic Engine</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>

            {/* 6. Career Readiness Analytics (wide) */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              custom={5}
              className="md:col-span-4"
            >
              <SpotlightCard className="h-full p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-brand/15 text-brand border border-brand/25 flex items-center justify-center mb-4">
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <h3 className="font-display text-xl font-bold text-ink mb-2">
                      Career Readiness Analytics
                    </h3>
                    <p className="text-sm text-ink-2 leading-relaxed max-w-md">
                      Track ATS &amp; interview trends, recurring missing keywords, 5-axis skill balance, and prioritized weak areas with CSV export.
                    </p>
                  </div>
                  <span className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-mono text-xs font-semibold tabular-nums">
                    <TrendingUp className="w-3.5 h-3.5" />
                    +18 pts / 30d
                  </span>
                </div>

                {/* Embedded miniature trend sparkline + radar polygon */}
                <div className="grid sm:grid-cols-12 gap-4 items-center p-4 rounded-xl bg-surface-2/70 border border-subtle">
                  <div className="sm:col-span-8">
                    <div className="flex justify-between text-[11px] font-mono text-ink-muted mb-2">
                      <span>Readiness Trend</span>
                      <span className="text-ink font-semibold tabular-nums">68% → 86%</span>
                    </div>
                    <svg viewBox="0 0 280 68" className="w-full h-16 overflow-visible" aria-hidden="true">
                      <defs>
                        <linearGradient id="landingSparkFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#818CF8" stopOpacity="0.32" />
                          <stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="landingSparkLine" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#818CF8" />
                          <stop offset="100%" stopColor="#2DD4BF" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M0 54 L46 46 L92 50 L140 34 L188 28 L234 18 L280 10 L280 68 L0 68 Z"
                        fill="url(#landingSparkFill)"
                      />
                      <path
                        d="M0 54 L46 46 L92 50 L140 34 L188 28 L234 18 L280 10"
                        fill="none"
                        stroke="url(#landingSparkLine)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx="280" cy="10" r="4" fill="#2DD4BF" />
                    </svg>
                  </div>

                  <div className="sm:col-span-4 flex flex-col items-center justify-center border-t sm:border-t-0 sm:border-l border-subtle pt-3 sm:pt-0 sm:pl-4">
                    <svg viewBox="0 0 90 90" className="w-16 h-16" aria-hidden="true">
                      <polygon
                        points="45,10 78,34 65,74 25,74 12,34"
                        fill="none"
                        stroke="currentColor"
                        className="text-strong"
                        strokeOpacity="0.35"
                        strokeWidth="1"
                      />
                      <polygon
                        points="45,26 62,38 56,59 34,59 28,38"
                        fill="none"
                        stroke="currentColor"
                        className="text-strong"
                        strokeOpacity="0.25"
                        strokeWidth="1"
                      />
                      <polygon
                        points="45,15 73,36 60,67 29,63 18,36"
                        fill="rgba(129, 140, 248, 0.28)"
                        stroke="#818CF8"
                        strokeWidth="1.8"
                      />
                    </svg>
                    <span className="text-[10px] font-mono text-ink-muted mt-1">5-Axis Radar</span>
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 3-STEP WORKFLOW TIMELINE */}
      <section id="workflow" className="py-20 sm:py-24 border-y border-subtle bg-surface/40 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal/10 border border-teal/20 text-teal text-xs font-mono uppercase tracking-wider font-semibold mb-4">
              <Zap className="w-3.5 h-3.5" />
              How It Works
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] text-ink mb-3">
              Three focused steps to stronger offers
            </h2>
            <p className="text-base text-ink-2">
              A tight feedback loop from first PDF upload to final mock interview.
            </p>
          </div>

          <div className="relative grid md:grid-cols-3 gap-8 lg:gap-10">
            {/* Connecting gradient line on desktop */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-7 left-[16.66%] right-[16.66%] h-px bg-gradient-to-r from-brand/40 via-teal/50 to-brand/40"
            />

            {STEPS.map((item, i) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.step}
                  variants={fadeUp}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.3 }}
                  custom={i}
                  className="relative flex flex-col items-center text-center"
                >
                  <div className="relative mb-6">
                    <div className="w-14 h-14 rounded-2xl bg-surface border border-strong/40 shadow-lg flex items-center justify-center text-brand">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-md bg-brand text-white font-mono text-[10px] font-bold shadow">
                      {item.step}
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-2 border border-subtle text-[11px] font-mono text-ink-muted mb-3">
                    {item.tag}
                  </span>
                  <h3 className="font-display text-lg font-bold text-ink mb-2">{item.title}</h3>
                  <p className="text-sm text-ink-2 leading-relaxed max-w-xs">{item.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HONEST TRANSPARENCY SECTION: AI + SMART FALLBACK */}
      <section id="transparency" className="py-20 sm:py-24 scroll-mt-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            variants={fadeUp}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.25 }}
            className="surface-card rounded-3xl p-7 sm:p-10 border border-subtle relative overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full bg-teal/10 blur-3xl"
            />
            <div className="relative grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-semibold mb-4">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Transparent Architecture
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.025em] text-ink mb-3">
                  Live AI when available. Smart heuristics always.
                </h2>
                <p className="text-sm sm:text-base text-ink-2 leading-relaxed">
                  Every analysis and interview badge clearly shows which engine powered it. No mystery scores, no broken screens when an API key is missing or rate-limited.
                </p>
              </div>

              <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-surface-2/75 border border-brand/25">
                  <div className="flex items-center gap-2.5 mb-3">
                    <span className="w-8 h-8 rounded-lg bg-brand/15 text-brand flex items-center justify-center">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <span className="font-display font-bold text-ink text-sm">Live AI Mode</span>
                  </div>
                  <p className="text-xs text-ink-2 leading-relaxed mb-3">
                    Rich contextual bullet rewrites, cover letter drafting, and nuanced technical follow-up critiques powered by configured LLMs.
                  </p>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-brand">
                    Deep semantic evaluation
                  </span>
                </div>

                <div className="p-5 rounded-2xl bg-surface-2/75 border border-teal/25">
                  <div className="flex items-center gap-2.5 mb-3">
                    <span className="w-8 h-8 rounded-lg bg-teal/15 text-teal flex items-center justify-center">
                      <Cpu className="w-4 h-4" />
                    </span>
                    <span className="font-display font-bold text-ink text-sm">Heuristic Fallback</span>
                  </div>
                  <p className="text-xs text-ink-2 leading-relaxed mb-3">
                    Deterministic keyword, structure, verb, and rubric scoring ensures instant, repeatable feedback even completely offline from LLM APIs.
                  </p>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-teal">
                    Zero downtime guarantee
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* CLOSING CTA */}
      <section className="pb-20 sm:pb-28 px-4 sm:px-6 lg:px-8">
        <motion.div
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.3 }}
          className="relative max-w-6xl mx-auto rounded-[2rem] overflow-hidden border border-brand/25 surface-card shadow-2xl"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 aurora-bg opacity-90" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-grid-pattern opacity-45" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-[520px] h-56 rounded-full bg-brand/25 blur-3xl"
          />

          <div className="relative px-6 sm:px-12 py-14 sm:py-20 text-center max-w-3xl mx-auto">
            <div className="flex justify-center mb-6">
              <BrandMark className="w-12 h-12" glow />
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-[-0.03em] text-ink mb-4">
              Ship your sharpest application yet.
            </h2>
            <p className="text-base sm:text-lg text-ink-2 mb-8 max-w-xl mx-auto leading-relaxed">
              Upload your resume, close keyword gaps with live re-scoring, and walk into your next interview ready.
            </p>
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center">
              <Link
                to={isAuthenticated ? '/dashboard' : '/register'}
                className="btn-primary inline-flex items-center justify-center gap-2 py-3.5 px-8 text-base"
              >
                {isAuthenticated ? 'Open Dashboard' : 'Start Free Today'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="btn-secondary inline-flex items-center justify-center gap-2 py-3.5 px-7 text-base"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        </motion.div>
      </section>
    </PageTransition>
  );
}
