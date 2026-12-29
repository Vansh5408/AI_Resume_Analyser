import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FileText,
  MessageSquare,
  TrendingUp,
  BarChart3,
  ArrowRight,
  ArrowUpRight,
  SlidersHorizontal,
  Sparkles,
  Mic,
  CheckCircle2,
  Clock,
  Activity,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api, { getApiErrorMessage } from '../services/api';
import {
  formatDate,
  getResourceId,
} from '../constants/options';
import ScoreRing from '../components/ScoreRing';
import SpotlightCard from '../components/SpotlightCard';
import AnimatedNumber from '../components/AnimatedNumber';
import { DashboardSkeleton } from '../components/Skeleton';
import PageTransition from '../components/PageTransition';
import ErrorBanner from '../components/ErrorBanner';
import EmptyState from '../components/EmptyState';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getReadinessMeta(score) {
  if (score >= 75) {
    return {
      label: 'Interview Ready',
      tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      summary: 'Strong alignment across your ATS audits and mock interview performance.',
    };
  }
  if (score >= 55) {
    return {
      label: 'Strong Momentum',
      tone: 'bg-brand/15 text-brand border-brand/25',
      summary: 'Solid foundation — closing a few keyword gaps will push you into top-tier readiness.',
    };
  }
  if (score >= 30) {
    return {
      label: 'Building Signal',
      tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
      summary: 'Keep running targeted mock interviews and refining resume quantification.',
    };
  }
  return {
    label: 'Getting Started',
    tone: 'bg-surface-2 text-ink-2 border-subtle',
    summary: 'Analyze a resume and finish one mock interview to unlock your live readiness index.',
  };
}

function formatRelativeDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatDate(value);
}

function getScorePillClass(score) {
  const num = Number(score) || 0;
  if (num >= 75) {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (num >= 55) {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  if (num >= 35) {
    return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/25';
  }
  return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25';
}

const WAVE_BARS = [0.35, 0.72, 0.5, 0.95, 0.62, 0.85, 0.42, 0.76, 0.55, 0.4];

const staggerContainer = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.05 },
  },
};

const fadeUpItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
};

export default function Dashboard() {
  const { user } = useAuth();
  const [resumeHistory, setResumeHistory] = useState([]);
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [overview, setOverview] = useState(null);
  const [resumeTotal, setResumeTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboardData = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const [resumeRes, interviewRes, overviewRes] = await Promise.allSettled([
        api.get('/resume/history?limit=5', { signal }),
        api.get('/interview/history?limit=5', { signal }),
        api.get('/analytics/overview?range=all', { signal }),
      ]);

      if (signal?.aborted) return;

      const failed = [];
      if (resumeRes.status === 'fulfilled') {
        const items = resumeRes.value.data?.data || [];
        setResumeHistory(items);
        setResumeTotal(resumeRes.value.data?.pagination?.total ?? items.length);
      } else {
        failed.push(getApiErrorMessage(resumeRes.reason, 'Failed to load resumes'));
      }

      if (interviewRes.status === 'fulfilled') {
        setInterviewHistory(interviewRes.value.data?.data || []);
      } else {
        failed.push(getApiErrorMessage(interviewRes.reason, 'Failed to load interviews'));
      }

      if (overviewRes.status === 'fulfilled') {
        setOverview(overviewRes.value.data?.data || null);
      }

      if (failed.length > 0 && resumeRes.status === 'rejected' && interviewRes.status === 'rejected') {
        setError(failed[0]);
      } else if (failed.length > 0) {
        setError('Some dashboard data could not be loaded. Showing available metrics.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboardData(controller.signal);
    return () => controller.abort();
  }, [loadDashboardData]);

  const greeting = useMemo(() => getGreeting(), []);
  const firstName = user?.name?.trim()?.split(/\s+/)[0] || user?.name || 'there';

  const latestAts = resumeHistory.length > 0 ? resumeHistory[0].atsScore : null;
  const avgAts =
    (overview?.resumes?.total ?? 0) > 0
      ? overview?.resumes?.avgAtsScore ?? latestAts
      : resumeHistory.length > 0
        ? Math.round(
            resumeHistory.reduce((sum, item) => sum + (Number(item.atsScore) || 0), 0) /
              resumeHistory.length
          )
        : null;

  const latestCompletedInterview = interviewHistory.find((i) => i.status === 'completed');
  const latestInterviewScore = latestCompletedInterview?.overallScore ?? null;
  const completedCount =
    overview?.interviews?.completed ??
    interviewHistory.filter((i) => i.status === 'completed').length;
  const inProgressCount =
    overview?.interviews?.inProgress ??
    interviewHistory.filter((i) => i.status !== 'completed').length;
  const readinessScore = overview?.careerReadinessScore ?? 0;
  const readinessMeta = getReadinessMeta(readinessScore);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <DashboardSkeleton />
      </div>
    );
  }

  const kpiCards = [
    {
      label: 'Total Analyses',
      value: resumeTotal,
      suffix: '',
      sub:
        (overview?.resumes?.bestAtsScore ?? 0) > 0
          ? `Best ATS: ${overview.resumes.bestAtsScore}%`
          : 'PDF & JD audits',
      icon: FileText,
      iconBg: 'bg-brand/15 text-brand border-brand/20',
      glow: 'bg-brand/15',
      spotlight: 'rgba(129, 140, 248, 0.14)',
    },
    {
      label: 'Avg ATS Score',
      value: avgAts,
      suffix: '%',
      sub: latestAts !== null ? `Latest: ${latestAts}%` : 'Upload a resume',
      icon: TrendingUp,
      iconBg: 'bg-teal/15 text-teal border-teal/20',
      glow: 'bg-teal/15',
      spotlight: 'rgba(45, 212, 191, 0.14)',
    },
    {
      label: 'Completed Interviews',
      value: completedCount,
      suffix: '',
      sub: inProgressCount > 0 ? `${inProgressCount} in progress` : 'Mock sessions done',
      icon: MessageSquare,
      iconBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/20',
      glow: 'bg-violet-500/15',
      spotlight: 'rgba(139, 92, 246, 0.14)',
    },
    {
      label: 'Latest Interview',
      value: latestInterviewScore,
      suffix: '%',
      sub: latestCompletedInterview?.role || 'Completed session',
      icon: BarChart3,
      iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/20',
      glow: 'bg-amber-500/15',
      spotlight: 'rgba(245, 158, 11, 0.14)',
    },
  ];

  return (
    <PageTransition className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Executive Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-2 border border-subtle text-[11px] font-medium text-ink-muted">
            <Sparkles className="w-3 h-3 text-brand" />
            <span>Command Center</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {greeting}, <span className="gradient-text">{firstName}</span>
          </h1>
          <p className="text-sm text-ink-muted">
            Track your readiness momentum, audit resumes, and sharpen interview delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/profile"
            className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-2"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-brand" />
            <span className="max-w-[200px] truncate">
              {user?.targetRole
                ? `${user.targetRole}${user.experienceLevel ? ` · ${user.experienceLevel}` : ''}`
                : 'Set Target Role'}
            </span>
          </Link>
          <Link
            to="/interview"
            className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Mock Interview</span>
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={() => loadDashboardData()} />

      {/* Asymmetric Top Bento Row: Hero Readiness + 4 KPI Spotlight Tiles */}
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5"
      >
        {/* Career Readiness Hero Card */}
        <motion.div variants={fadeUpItem} className="lg:col-span-5">
          <SpotlightCard
            spotlightColor="rgba(129, 140, 248, 0.16)"
            className="h-full bg-gradient-to-br from-brand/10 via-surface to-teal/5 border-brand/20"
          >
            <div className="relative h-full p-6 flex flex-col justify-between">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-brand/15 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-20 -left-16 w-48 h-48 rounded-full bg-teal/10 blur-3xl"
              />

              <div className="relative flex flex-col sm:flex-row items-center gap-6 my-auto">
                <div className="relative flex-shrink-0">
                  <div
                    aria-hidden="true"
                    className="absolute inset-2 rounded-full bg-brand/15 blur-xl"
                  />
                  <ScoreRing
                    score={readinessScore}
                    size={136}
                    suffix="%"
                    label="Readiness"
                    subtitle="Index"
                  />
                </div>

                <div className="text-center sm:text-left space-y-2.5 min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${readinessMeta.tone}`}
                  >
                    <Activity className="w-3 h-3" />
                    {readinessMeta.label}
                  </span>
                  <h2 className="font-display text-lg font-bold text-ink tracking-tight">
                    Career Readiness Score
                  </h2>
                  <p className="text-xs text-ink-2 leading-relaxed">{readinessMeta.summary}</p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1 text-[11px] font-mono text-ink-muted">
                    <span className="px-2 py-0.5 rounded-md bg-surface-2/80 border border-subtle">
                      ATS 45%
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-surface-2/80 border border-subtle">
                      Interview 55%
                    </span>
                  </div>
                </div>
              </div>

              <div className="relative mt-5 pt-4 border-t border-subtle flex items-center justify-between gap-3">
                <span className="text-xs text-ink-muted">
                  {overview?.interviews?.completed
                    ? `Based on ${overview.resumes?.total ?? 0} audits & ${overview.interviews.completed} sessions`
                    : 'Weighted from ATS & completed interviews'}
                </span>
                <Link
                  to="/analytics"
                  className="group inline-flex items-center gap-1 text-xs font-semibold text-brand hover:opacity-85 transition-opacity whitespace-nowrap"
                >
                  View Trend
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
          </SpotlightCard>
        </motion.div>

        {/* 4 KPI Spotlight Tiles */}
        <div className="lg:col-span-7 grid grid-cols-2 gap-4 sm:gap-5">
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <motion.div key={kpi.label} variants={fadeUpItem}>
                <SpotlightCard
                  spotlightColor={kpi.spotlight}
                  className="surface-card-hover h-full"
                >
                  <div className="relative h-full p-5 flex flex-col justify-between">
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-70 ${kpi.glow}`}
                    />
                    <div className="relative flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink-muted">{kpi.label}</p>
                        <div className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-ink tabular-nums">
                          {kpi.value !== null && kpi.value !== undefined ? (
                            <AnimatedNumber value={Number(kpi.value)} suffix={kpi.suffix} />
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </div>
                      </div>
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${kpi.iconBg}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>
                    <p className="relative mt-4 text-xs text-ink-muted truncate" title={kpi.sub}>
                      {kpi.sub}
                    </p>
                  </div>
                </SpotlightCard>
              </motion.div>
            );
          })}
        </div>
      </motion.div>

      {/* 2 High-Impact Action Launch Bento Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <SpotlightCard
          spotlightColor="rgba(129, 140, 248, 0.18)"
          className="surface-card-hover bg-gradient-to-br from-brand/10 via-surface to-surface border-brand/20"
        >
          <div className="relative h-full p-6 flex flex-col justify-between">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-6 top-6 hidden sm:flex flex-col gap-1.5 w-28 opacity-55 group-hover:opacity-80 transition-opacity"
            >
              <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden">
                <div className="h-full w-4/5 rounded-full bg-brand" />
              </div>
              <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden">
                <div className="h-full w-3/5 rounded-full bg-teal" />
              </div>
              <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden">
                <div className="h-full w-11/12 rounded-full bg-violet-400" />
              </div>
            </div>

            <div className="space-y-3 pr-0 sm:pr-32">
              <div className="w-11 h-11 rounded-xl bg-brand/15 border border-brand/25 text-brand flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <h2 className="font-display text-xl font-bold text-ink tracking-tight">
                Analyze New Resume
              </h2>
              <p className="text-sm text-ink-2 leading-relaxed">
                Upload a PDF against any job description for 5-factor ATS scoring, AI bullet rewrites, interactive re-scoring, and cover letters.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-4">
              <Link
                to="/resume-analyzer"
                className="btn-primary inline-flex items-center gap-2 text-sm"
              >
                <span>Open Resume Studio</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <span className="text-[11px] font-mono text-ink-muted hidden sm:inline">
                PDF · 5MB max
              </span>
            </div>
          </div>
        </SpotlightCard>

        <SpotlightCard
          spotlightColor="rgba(45, 212, 191, 0.18)"
          className="surface-card-hover bg-gradient-to-br from-teal/10 via-surface to-surface border-teal/20"
        >
          <div className="relative h-full p-6 flex flex-col justify-between">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-6 top-7 hidden sm:flex items-end gap-1 h-11 opacity-55 group-hover:opacity-85 transition-opacity"
            >
              {WAVE_BARS.map((scale, idx) => (
                <span
                  key={idx}
                  className="w-1.5 rounded-full bg-teal"
                  style={{ height: `${Math.round(scale * 100)}%` }}
                />
              ))}
            </div>

            <div className="space-y-3 pr-0 sm:pr-32">
              <div className="w-11 h-11 rounded-xl bg-teal/15 border border-teal/25 text-teal flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <h2 className="font-display text-xl font-bold text-ink tracking-tight">
                Launch Mock Interview
              </h2>
              <p className="text-sm text-ink-2 leading-relaxed">
                Enter a distraction-free studio with voice dictation, smart pacing timers, resume-tailored questions, and 5-axis rubric grading.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-4">
              <Link
                to="/interview"
                className="btn-success inline-flex items-center gap-2 text-sm"
              >
                <span>Enter Interview Studio</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <span className="text-[11px] font-mono text-ink-muted hidden sm:inline">
                Voice + 5-axis AI
              </span>
            </div>
          </div>
        </SpotlightCard>
      </div>

      {/* Bottom Split Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Resume Analyses */}
        <section className="surface-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-base font-bold text-ink tracking-tight">
                Recent Resume Analyses
              </h3>
              {resumeTotal > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[11px] font-mono text-ink-muted tabular-nums">
                  {resumeTotal}
                </span>
              )}
            </div>
            <Link
              to="/resume-analyzer"
              className="text-xs font-semibold text-brand hover:opacity-80 transition-opacity inline-flex items-center gap-1"
            >
              Open Analyzer
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {resumeHistory.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="No resume analyses yet"
              description="Upload your first PDF resume and job description to unlock ATS scoring and tailored rewrites."
              actionLabel="Analyze First Resume"
              actionTo="/resume-analyzer"
            />
          ) : (
            <div className="space-y-2.5">
              {resumeHistory.map((r) => {
                const rid = getResourceId(r);
                return (
                  <Link
                    to={rid ? `/resume-analyzer/${rid}` : '/resume-analyzer'}
                    key={rid || r.fileName}
                    className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-2/60 border border-subtle hover:border-strong hover:bg-surface-2 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-lg bg-brand/10 border border-brand/20 text-brand flex items-center justify-center flex-shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p
                            className="text-sm font-semibold text-ink truncate"
                            title={r.fileName}
                          >
                            {r.fileName}
                          </p>
                          {r.hasImprovedVersion && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-teal/15 text-teal border border-teal/25 flex-shrink-0">
                              Enhanced
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1.5">
                          <Clock className="w-3 h-3 flex-shrink-0" />
                          <span>{formatRelativeDate(r.createdAt)}</span>
                          <span className="opacity-40">·</span>
                          <span>{formatDate(r.createdAt)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold tabular-nums border ${getScorePillClass(
                          r.atsScore
                        )}`}
                      >
                        {r.atsScore}%
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-ink-muted opacity-40 group-hover:opacity-100 group-hover:text-brand group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Interviews */}
        <section className="surface-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-base font-bold text-ink tracking-tight">
                Recent Interviews
              </h3>
              {completedCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[11px] font-mono text-ink-muted tabular-nums">
                  {completedCount} done
                </span>
              )}
            </div>
            <Link
              to="/interview"
              className="text-xs font-semibold text-brand hover:opacity-80 transition-opacity inline-flex items-center gap-1"
            >
              New Session
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {interviewHistory.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="w-6 h-6" />}
              title="No interviews taken yet"
              description="Practice realistic role-specific questions with voice input and track every score over time."
              actionLabel="Start Mock Interview"
              actionTo="/interview"
            />
          ) : (
            <div className="space-y-2.5">
              {interviewHistory.map((i) => {
                const iid = getResourceId(i);
                const isCompleted = i.status === 'completed';
                return (
                  <Link
                    to={iid ? `/interview/${iid}` : '/interview'}
                    key={iid || `${i.role}-${i.createdAt}`}
                    className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-2/60 border border-subtle hover:border-strong hover:bg-surface-2 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative w-9 h-9 rounded-lg bg-surface border border-subtle flex items-center justify-center flex-shrink-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            isCompleted
                              ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                              : 'bg-amber-500 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.6)]'
                          }`}
                          aria-label={isCompleted ? 'Completed' : 'In progress'}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">{i.role}</p>
                          {i.mode === 'resume-tailored' && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-brand/15 text-brand border border-brand/25 rounded flex-shrink-0">
                              Tailored
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 truncate">
                          {i.experienceLevel} · {formatRelativeDate(i.createdAt)}
                          {typeof i.answeredCount === 'number' && typeof i.totalQuestions === 'number'
                            ? ` · ${i.answeredCount}/${i.totalQuestions} answered`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {isCompleted ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-bold tabular-nums border ${getScorePillClass(
                            i.overallScore
                          )}`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {i.overallScore ?? 0}%
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 px-2.5 py-1 rounded-full font-semibold">
                          Resume
                        </span>
                      )}
                      <ArrowUpRight className="w-4 h-4 text-ink-muted opacity-40 group-hover:opacity-100 group-hover:text-brand group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PageTransition>
  );
}
