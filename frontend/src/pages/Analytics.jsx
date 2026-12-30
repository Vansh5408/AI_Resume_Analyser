import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  RadialLinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar, Radar } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Download,
  AlertTriangle,
  Clock,
  Award,
  Trophy,
  CheckCircle2,
  Filter,
  ArrowUpRight,
  Flame,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import {
  ROLES,
  formatShortDate,
  formatDuration,
  getScoreTextClass,
  getScoreBarClass,
} from '../constants/options';
import { downloadTextFile, escapeCsvCell } from '../utils/download';
import ScoreRing from '../components/ScoreRing';
import SpotlightCard from '../components/SpotlightCard';
import SegmentedControl from '../components/SegmentedControl';
import AnimatedNumber from '../components/AnimatedNumber';
import { AnalyticsSkeleton } from '../components/Skeleton';
import PageTransition from '../components/PageTransition';
import ErrorBanner from '../components/ErrorBanner';
import EmptyState from '../components/EmptyState';

ChartJS.register(
  CategoryScale,
  LinearScale,
  RadialLinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const RANGE_OPTIONS = [
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
  { value: 'all', label: 'All' },
];

const MONO_FONT = "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace";
const SANS_FONT = "'Inter', system-ui, -apple-system, sans-serif";

// Disambiguate multiple entries on the same calendar day
function buildUniqueDateLabels(entries, getDate) {
  const counts = {};
  return entries.map((entry) => {
    const base = formatShortDate(getDate(entry));
    counts[base] = (counts[base] || 0) + 1;
    return counts[base] > 1 ? `${base} #${counts[base]}` : base;
  });
}

function getSeverityMeta(score) {
  const num = Number(score) || 0;
  if (num < 45) {
    return {
      label: 'Critical',
      cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
    };
  }
  if (num < 65) {
    return {
      label: 'Needs Focus',
      cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
    };
  }
  return {
    label: 'Polish',
    cls: 'bg-brand/15 text-brand border-brand/25',
  };
}

function getActionLinkForArea(area) {
  const text = `${area?.category || ''} ${area?.area || ''}`.toLowerCase();
  if (/resume|ats|keyword|format|section|length|verb|density/.test(text)) {
    return { to: '/resume-analyzer', label: 'Optimize Resume' };
  }
  return { to: '/interview', label: 'Practice Interview' };
}

function getHeatChipStyle(count, maxCount, tone, isDark) {
  const ratio = maxCount > 0 ? count / maxCount : 0;
  if (tone === 'missing') {
    if (ratio >= 0.75) {
      return isDark
        ? 'bg-rose-500/25 text-rose-200 border-rose-400/50 shadow-[0_0_16px_-6px_rgba(244,63,94,0.55)]'
        : 'bg-rose-500/20 text-rose-800 border-rose-500/45';
    }
    if (ratio >= 0.45) {
      return isDark
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
        : 'bg-rose-500/15 text-rose-700 border-rose-400/35';
    }
    return isDark
      ? 'bg-rose-500/10 text-rose-300/90 border-rose-500/25'
      : 'bg-rose-500/10 text-rose-700 border-rose-300/45';
  }

  if (ratio >= 0.75) {
    return isDark
      ? 'bg-teal/25 text-teal-200 border-teal/50 shadow-[0_0_16px_-6px_rgba(45,212,191,0.55)]'
      : 'bg-emerald-500/20 text-emerald-800 border-emerald-500/45';
  }
  if (ratio >= 0.45) {
    return isDark
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      : 'bg-emerald-500/15 text-emerald-700 border-emerald-400/35';
  }
  return isDark
    ? 'bg-emerald-500/10 text-emerald-300/90 border-emerald-500/25'
    : 'bg-emerald-500/10 text-emerald-700 border-emerald-300/45';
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

export default function Analytics() {
  const { isDark } = useTheme();
  const [range, setRange] = useState('all');
  const [roleFilter, setRoleFilter] = useState('');
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ range });
        if (roleFilter) params.set('role', roleFilter);

        const res = await api.get(`/analytics/overview?${params.toString()}`, { signal });
        if (!signal?.aborted) setOverview(res.data?.data || null);
      } catch (err) {
        if (signal?.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setError(getApiErrorMessage(err, 'Failed to load analytics overview.'));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [range, roleFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics]);

  const handleExportCsv = () => {
    if (!overview) return;
    const rows = [['Type', 'Date', 'Label', 'Score', 'Keyword Score', 'Formatting Score']];

    (overview.resumes?.trend || []).forEach((r) => {
      rows.push([
        'Resume',
        r.date || '',
        r.fileName || '',
        r.atsScore ?? '',
        r.keywordScore ?? '',
        r.formattingScore ?? '',
      ]);
    });

    (overview.interviews?.trend || []).forEach((i) => {
      rows.push(['Interview', i.date || '', i.role || '', i.score ?? '', '', '']);
    });

    const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    downloadTextFile(csv, `careerforge-analytics-${range}.csv`, 'text/csv;charset=utf-8');
    toast.success('Exported analytics CSV.');
  };

  // Theme-adaptive Chart.js palette
  const chartPalette = useMemo(
    () => ({
      grid: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)',
      angleLine: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.12)',
      tick: isDark ? '#94A3B8' : '#475569',
      legend: isDark ? '#CBD5E1' : '#334155',
      pointLabel: isDark ? '#E2E8F0' : '#1E293B',
      tooltipBg: isDark ? 'rgba(13, 18, 31, 0.94)' : 'rgba(255, 255, 255, 0.96)',
      tooltipTitle: isDark ? '#F8FAFC' : '#0F172A',
      tooltipBody: isDark ? '#CBD5E1' : '#334155',
      tooltipBorder: isDark ? 'rgba(129, 140, 248, 0.28)' : 'rgba(15, 23, 42, 0.12)',
      brand: isDark ? '#818CF8' : '#4F46E5',
      brandRgb: isDark ? '129, 140, 248' : '79, 70, 229',
      teal: isDark ? '#2DD4BF' : '#0D9488',
      tealRgb: isDark ? '45, 212, 191' : '13, 148, 136',
      violet: isDark ? '#A78BFA' : '#7C3AED',
      pointBorder: isDark ? '#0D121F' : '#FFFFFF',
      bars: isDark
        ? ['#818CF8', '#2DD4BF', '#A78BFA', '#FBBF24', '#38BDF8', '#FB7185', '#34D399', '#F472B6']
        : ['#4F46E5', '#0D9488', '#7C3AED', '#D97706', '#0284C7', '#E11D48', '#059669', '#DB2777'],
    }),
    [isDark]
  );

  if (loading && !overview) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <AnalyticsSkeleton />
      </div>
    );
  }

  const resumes = overview?.resumes || {};
  const interviews = overview?.interviews || {};
  const weakAreas = overview?.weakAreas || [];
  const hasData = (resumes.total || 0) > 0 || (interviews.total || 0) > 0;

  const interviewTrend = [...(interviews.trend || [])].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  const resumeTrend = [...(resumes.trend || [])].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  const byRole = interviews.byRole || [];
  const skills = interviews.skillAverages || {};
  const hasSkills = Object.values(skills).some((v) => Number(v) > 0);

  const totalSessions = (interviews.completed ?? 0) + (interviews.inProgress ?? 0);
  const completedRatio = totalSessions > 0 ? Math.round(((interviews.completed ?? 0) / totalSessions) * 100) : 0;
  const bestInterview =
    interviews.bestScore ??
    (interviewTrend.length > 0
      ? Math.max(...interviewTrend.map((t) => Number(t.score) || 0))
      : 0);

  const baseTooltip = {
    backgroundColor: chartPalette.tooltipBg,
    titleColor: chartPalette.tooltipTitle,
    bodyColor: chartPalette.tooltipBody,
    borderColor: chartPalette.tooltipBorder,
    borderWidth: 1,
    padding: 12,
    cornerRadius: 12,
    boxPadding: 5,
    titleFont: { family: SANS_FONT, size: 12, weight: '600' },
    bodyFont: { family: MONO_FONT, size: 11 },
  };

  // 1. Interview Score Trend (Gradient Area Line)
  const interviewLineData = {
    labels: buildUniqueDateLabels(interviewTrend, (s) => s.date),
    datasets: [
      {
        label: 'Interview Score (%)',
        data: interviewTrend.map((s) => s.score),
        borderColor: chartPalette.brand,
        borderWidth: 2.5,
        backgroundColor: (context) => {
          const { chart } = context;
          const { ctx, chartArea } = chart;
          if (!chartArea) return `rgba(${chartPalette.brandRgb}, 0.16)`;
          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          gradient.addColorStop(0, `rgba(${chartPalette.brandRgb}, ${isDark ? 0.34 : 0.24})`);
          gradient.addColorStop(1, `rgba(${chartPalette.brandRgb}, 0.01)`);
          return gradient;
        },
        fill: true,
        tension: 0.38,
        pointRadius: 4.5,
        pointHoverRadius: 7,
        pointBackgroundColor: chartPalette.brand,
        pointBorderColor: chartPalette.pointBorder,
        pointBorderWidth: 2,
      },
    ],
  };

  const interviewLineOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0;
            const entry = interviewTrend[idx];
            return entry ? `${entry.role || 'Interview'} (${formatShortDate(entry.date)})` : '';
          },
          label: (item) => `Score: ${item.parsed.y}%`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: chartPalette.grid },
        ticks: { color: chartPalette.tick, font: { family: MONO_FONT, size: 11 } },
      },
      y: {
        min: 0,
        max: 100,
        grid: { color: chartPalette.grid },
        border: { display: false },
        ticks: {
          stepSize: 20,
          color: chartPalette.tick,
          font: { family: MONO_FONT, size: 11 },
          callback: (val) => `${val}%`,
        },
      },
    },
  };

  // 2. ATS Factor Breakdown (Multi-line)
  const atsTrendData = {
    labels: buildUniqueDateLabels(resumeTrend, (r) => r.date),
    datasets: [
      {
        label: 'ATS Score',
        data: resumeTrend.map((r) => r.atsScore),
        borderColor: chartPalette.teal,
        borderWidth: 2.5,
        backgroundColor: (context) => {
          const { chart } = context;
          const { ctx, chartArea } = chart;
          if (!chartArea) return `rgba(${chartPalette.tealRgb}, 0.14)`;
          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          gradient.addColorStop(0, `rgba(${chartPalette.tealRgb}, ${isDark ? 0.28 : 0.18})`);
          gradient.addColorStop(1, `rgba(${chartPalette.tealRgb}, 0.0)`);
          return gradient;
        },
        fill: true,
        tension: 0.36,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: chartPalette.teal,
        pointBorderColor: chartPalette.pointBorder,
        pointBorderWidth: 2,
      },
      {
        label: 'Keywords',
        data: resumeTrend.map((r) => r.keywordScore),
        borderColor: chartPalette.brand,
        borderWidth: 2,
        borderDash: [5, 4],
        fill: false,
        tension: 0.36,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: chartPalette.brand,
      },
      {
        label: 'Formatting',
        data: resumeTrend.map((r) => r.formattingScore),
        borderColor: chartPalette.violet,
        borderWidth: 2,
        borderDash: [2, 3],
        fill: false,
        tension: 0.36,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: chartPalette.violet,
      },
    ],
  };

  const atsTrendOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          color: chartPalette.legend,
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 8,
          boxHeight: 8,
          padding: 16,
          font: { family: SANS_FONT, size: 11, weight: '500' },
        },
      },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0;
            const entry = resumeTrend[idx];
            return entry ? `${entry.fileName || 'Resume'} (${formatShortDate(entry.date)})` : '';
          },
          label: (item) => `${item.dataset.label}: ${item.parsed.y}%`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: chartPalette.grid },
        ticks: { color: chartPalette.tick, font: { family: MONO_FONT, size: 11 } },
      },
      y: {
        min: 0,
        max: 100,
        grid: { color: chartPalette.grid },
        border: { display: false },
        ticks: {
          stepSize: 20,
          color: chartPalette.tick,
          font: { family: MONO_FONT, size: 11 },
          callback: (val) => `${val}%`,
        },
      },
    },
  };

  // 3. 5-Axis Skill Radar
  const radarData = {
    labels: ['Accuracy', 'Clarity', 'Confidence', 'Completeness', 'Depth'],
    datasets: [
      {
        label: 'Average (0–10)',
        data: [
          skills.accuracy ?? 0,
          skills.clarity ?? 0,
          skills.confidence ?? 0,
          skills.completeness ?? 0,
          skills.depth ?? 0,
        ],
        backgroundColor: `rgba(${chartPalette.brandRgb}, ${isDark ? 0.26 : 0.16})`,
        borderColor: chartPalette.brand,
        borderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: chartPalette.brand,
        pointBorderColor: chartPalette.pointBorder,
        pointBorderWidth: 2,
      },
    ],
  };

  const radarOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          label: (item) => `${item.label}: ${item.parsed.r}/10`,
        },
      },
    },
    scales: {
      r: {
        min: 0,
        max: 10,
        grid: { color: chartPalette.grid },
        angleLines: { color: chartPalette.angleLine },
        pointLabels: {
          color: chartPalette.pointLabel,
          font: { family: SANS_FONT, size: 12, weight: '600' },
        },
        ticks: {
          stepSize: 2,
          backdropColor: 'transparent',
          color: chartPalette.tick,
          font: { family: MONO_FONT, size: 10 },
        },
      },
    },
  };

  // 4. Performance by Role (Rounded Horizontal Bars with Full-Name Tooltips)
  const useHorizontalBars = byRole.length > 0;
  const barChartData = {
    labels: byRole.map((r) => r.role),
    datasets: [
      {
        label: 'Average Score (%)',
        data: byRole.map((r) => r.avgScore),
        backgroundColor: byRole.map((_, idx) => chartPalette.bars[idx % chartPalette.bars.length]),
        borderRadius: 8,
        borderSkipped: false,
        maxBarThickness: 28,
      },
    ],
  };

  const barChartOptions = {
    indexAxis: useHorizontalBars ? 'y' : 'x',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          title: (items) => byRole[items[0]?.dataIndex ?? 0]?.role || '',
          label: (item) => {
            const row = byRole[item.dataIndex];
            const scoreVal = useHorizontalBars ? item.parsed.x : item.parsed.y;
            return `Avg: ${scoreVal}% (${row?.count || 0} ${row?.count === 1 ? 'session' : 'sessions'})`;
          },
        },
      },
    },
    scales: {
      x: {
        min: 0,
        max: 100,
        grid: { color: chartPalette.grid },
        border: { display: false },
        ticks: {
          stepSize: 20,
          color: chartPalette.tick,
          font: { family: MONO_FONT, size: 11 },
          callback: (val) => `${val}%`,
        },
      },
      y: {
        grid: { display: false },
        border: { color: chartPalette.grid },
        ticks: {
          color: chartPalette.pointLabel,
          font: { family: SANS_FONT, size: 11, weight: '500' },
        },
      },
    },
  };

  const missingKeywords = resumes.topMissingKeywords || [];
  const matchedKeywords = resumes.topMatchedKeywords || [];
  const maxMissingCount = Math.max(1, ...missingKeywords.map((k) => Number(k.count) || 0));
  const maxMatchedCount = Math.max(1, ...matchedKeywords.map((k) => Number(k.count) || 0));

  const visibleChartsCount =
    (interviewTrend.length > 0 ? 1 : 0) +
    (resumeTrend.length > 0 ? 1 : 0) +
    (hasSkills ? 1 : 0) +
    (byRole.length > 0 ? 1 : 0);

  return (
    <PageTransition className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header + Floating Glass Filter Bar */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-2 border border-subtle text-[11px] font-medium text-ink-muted">
            <Sparkles className="w-3 h-3 text-teal" />
            <span>Executive Insights</span>
            {loading && overview && (
              <span className="ml-1 inline-flex items-center gap-1 text-brand font-mono">
                · updating
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Performance Analytics
          </h1>
          <p className="text-sm text-ink-muted">
            Unified career readiness, keyword frequency heatmap, and 5-axis skill breakdown.
          </p>
        </div>

        <div className="glass rounded-2xl p-2 flex flex-wrap items-center gap-2 border border-subtle self-start xl:self-auto">
          <SegmentedControl
            layoutId="analytics-range"
            size="sm"
            options={RANGE_OPTIONS}
            value={range}
            onChange={setRange}
          />

          <div className="relative flex items-center">
            <Filter className="w-3.5 h-3.5 text-ink-muted absolute left-3 pointer-events-none" />
            <select
              aria-label="Filter interviews by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="input-field !w-auto !py-1.5 !pl-8 !pr-7 !rounded-lg text-xs font-medium bg-surface-2/70"
            >
              <option value="">All Roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!hasData}
            className="btn-secondary !py-1.5 !px-3 !rounded-lg text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {roleFilter && overview?.resumesFilteredByRole === false && (
        <p className="text-xs text-ink-muted">
          Role filter applies to interviews only. Resume and ATS metrics reflect all uploaded resumes in the selected timeframe.
        </p>
      )}

      <ErrorBanner message={error} onRetry={() => loadAnalytics()} />

      {!hasData && !error ? (
        <div className="surface-card py-14">
          <EmptyState
            icon={<BarChart3 className="w-7 h-7" />}
            title="No analytics data for this filter"
            description="Complete a resume analysis or mock interview to unlock trend charts, keyword heatmaps, skill radar, and weak-area action plans."
            actionLabel="Analyze a Resume"
            actionTo="/resume-analyzer"
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Giant Readiness Hero + Practice Stats Bento */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <SpotlightCard
              spotlightColor="rgba(129, 140, 248, 0.16)"
              className="lg:col-span-5 bg-gradient-to-br from-brand/10 via-surface to-teal/5 border-brand/20"
            >
              <div className="relative h-full p-6 sm:p-7 flex flex-col justify-between">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-brand/15 blur-3xl"
                />
                <div className="relative flex flex-col sm:flex-row items-center gap-6 my-auto">
                  <div className="relative flex-shrink-0">
                    <div
                      aria-hidden="true"
                      className="absolute inset-3 rounded-full bg-brand/15 blur-xl"
                    />
                    <ScoreRing
                      score={overview?.careerReadinessScore ?? 0}
                      size={152}
                      suffix="%"
                      label="Readiness"
                      subtitle="Overall"
                    />
                  </div>
                  <div className="text-center sm:text-left space-y-2.5 flex-1 min-w-0">
                    <h2 className="font-display text-xl font-bold text-ink tracking-tight">
                      Career Readiness
                    </h2>
                    <p className="text-xs text-ink-2 leading-relaxed">
                      Weighted blend of <strong>45%</strong> average ATS score and <strong>55%</strong> average completed interview score.
                    </p>
                    <div className="space-y-2 pt-1">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono text-ink-muted">
                          <span>Avg ATS</span>
                          <span className="text-teal font-semibold">
                            {resumes.total ? `${resumes.avgAtsScore ?? 0}%` : '—'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal transition-all duration-700"
                            style={{ width: `${Math.min(100, Math.max(0, resumes.avgAtsScore ?? 0))}%` }}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono text-ink-muted">
                          <span>Avg Interview</span>
                          <span className="text-brand font-semibold">
                            {interviews.completed ? `${interviews.avgScore ?? 0}%` : '—'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand transition-all duration-700"
                            style={{ width: `${Math.min(100, Math.max(0, interviews.avgScore ?? 0))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </SpotlightCard>

            {/* 4 Practice Stats Spotlight Cards */}
            <div className="lg:col-span-7 grid grid-cols-2 gap-4 sm:gap-5">
              <SpotlightCard
                spotlightColor="rgba(129, 140, 248, 0.14)"
                className="surface-card-hover"
              >
                <div className="h-full p-5 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-ink-muted">Total Practice Time</p>
                      <p className="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums mt-2">
                        {formatDuration(interviews.totalPracticeSeconds)}
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-brand/15 border border-brand/20 text-brand flex items-center justify-center flex-shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                  </div>
                  <p className="text-xs font-mono text-ink-muted mt-4">
                    {interviews.completed
                      ? `~${formatDuration(
                          (interviews.totalPracticeSeconds || 0) / Math.max(1, interviews.completed)
                        )} / session`
                      : 'Across mock sessions'}
                  </p>
                </div>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(139, 92, 246, 0.14)"
                className="surface-card-hover"
              >
                <div className="h-full p-5 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-ink-muted">Completed vs Active</p>
                      <div className="flex items-baseline gap-1.5 mt-2">
                        <span className="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums">
                          <AnimatedNumber value={interviews.completed ?? 0} />
                        </span>
                        <span className="font-mono text-xs text-ink-muted">
                          / {interviews.inProgress ?? 0} active
                        </span>
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/20 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="mt-4 space-y-1.5">
                    <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-500 transition-all duration-700"
                        style={{ width: `${completedRatio}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-mono text-ink-muted">
                      {completedRatio}% completion rate
                    </p>
                  </div>
                </div>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(45, 212, 191, 0.14)"
                className="surface-card-hover"
              >
                <div className="h-full p-5 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-ink-muted">Best ATS Score</p>
                      <p className={`font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${resumes.total ? getScoreTextClass(resumes.bestAtsScore ?? 0) : 'text-ink-muted'}`}>
                        {resumes.total ? (
                          <AnimatedNumber value={resumes.bestAtsScore ?? 0} suffix="%" />
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-teal/15 border border-teal/20 text-teal flex items-center justify-center flex-shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                  </div>
                  <p className="text-xs font-mono text-ink-muted mt-4 truncate">
                    {resumes.total ?? 0} audits · KW {resumes.avgKeywordScore ?? 0}% · Fmt{' '}
                    {resumes.avgFormattingScore ?? 0}%
                  </p>
                </div>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(245, 158, 11, 0.14)"
                className="surface-card-hover"
              >
                <div className="h-full p-5 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-ink-muted">Best Interview</p>
                      <p className={`font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${interviews.completed ? getScoreTextClass(bestInterview) : 'text-ink-muted'}`}>
                        {interviews.completed ? (
                          <AnimatedNumber value={bestInterview} suffix="%" />
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
                      <Trophy className="w-5 h-5" />
                    </div>
                  </div>
                  <p className="text-xs font-mono text-ink-muted mt-4">
                    Avg interview: {interviews.completed ? `${interviews.avgScore ?? 0}%` : '—'}
                  </p>
                </div>
              </SpotlightCard>
            </div>
          </div>

          {/* Theme-Adaptive Chart.js Bento */}
          {visibleChartsCount > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {interviewTrend.length > 0 && (
                <section className={`surface-card p-5 sm:p-6 ${visibleChartsCount === 1 ? 'lg:col-span-2' : ''}`}>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-ink tracking-tight">
                        Interview Score Trend
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Completed session trajectory across selected timeframe
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/10 text-brand border border-brand/20 text-[11px] font-mono">
                      <TrendingUp className="w-3 h-3" />
                      {interviewTrend.length} pts
                    </span>
                  </div>
                  <div
                    className="relative h-72"
                    role="img"
                    aria-label="Line chart of interview score trend over time"
                  >
                    <Line
                      key={`interview-line-${isDark ? 'dark' : 'light'}`}
                      data={interviewLineData}
                      options={interviewLineOptions}
                    />
                  </div>
                </section>
              )}

              {resumeTrend.length > 0 && (
                <section className={`surface-card p-5 sm:p-6 ${visibleChartsCount === 1 ? 'lg:col-span-2' : ''}`}>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-ink tracking-tight">
                        ATS Factor Breakdown
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Overall ATS, keyword match, and formatting scores over time
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-teal/10 text-teal border border-teal/20 text-[11px] font-mono">
                      {resumeTrend.length} audits
                    </span>
                  </div>
                  <div
                    className="relative h-72"
                    role="img"
                    aria-label="Line chart of ATS, keyword, and formatting scores over time"
                  >
                    <Line
                      key={`ats-line-${isDark ? 'dark' : 'light'}`}
                      data={atsTrendData}
                      options={atsTrendOptions}
                    />
                  </div>
                </section>
              )}

              {hasSkills && (
                <section className={`surface-card p-5 sm:p-6 ${visibleChartsCount === 3 && byRole.length === 0 ? 'lg:col-span-2' : ''}`}>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-ink tracking-tight">
                        5-Axis Skill Radar
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Average grading across Accuracy, Clarity, Confidence, Completeness &amp; Depth
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[11px] font-mono text-ink-muted">
                      0–10 scale
                    </span>
                  </div>
                  <div
                    className="relative h-72"
                    role="img"
                    aria-label="Radar chart of accuracy, clarity, confidence, completeness, and depth averages"
                  >
                    <Radar
                      key={`skill-radar-${isDark ? 'dark' : 'light'}`}
                      data={radarData}
                      options={radarOptions}
                    />
                  </div>
                </section>
              )}

              {byRole.length > 0 && (
                <section className={`surface-card p-5 sm:p-6 ${visibleChartsCount === 3 ? 'lg:col-span-2' : ''}`}>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-ink tracking-tight">
                        Performance by Role
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Average completed interview scores grouped by role track
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[11px] font-mono text-ink-muted">
                      {byRole.length} {byRole.length === 1 ? 'role' : 'roles'}
                    </span>
                  </div>
                  <div
                    className="relative h-72"
                    role="img"
                    aria-label="Bar chart of average interview scores by role"
                  >
                    <Bar
                      key={`role-bar-${isDark ? 'dark' : 'light'}`}
                      data={barChartData}
                      options={barChartOptions}
                    />
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Missing & Matched Keyword Heatmap Chips */}
          {(missingKeywords.length > 0 || matchedKeywords.length > 0) && (
            <section className="surface-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-rose-500" />
                  <h3 className="font-display text-base font-bold text-ink tracking-tight">
                    Keyword Frequency Heatmap
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-ink-muted">
                  Intensity scales with recurring frequency
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {missingKeywords.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                        Top Missing Keywords
                      </h4>
                      <span className="text-[11px] font-mono text-ink-muted">
                        Low → High gap
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {missingKeywords.map((item) => (
                        <span
                          key={item.keyword}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-transform hover:scale-[1.03] ${getHeatChipStyle(
                            item.count,
                            maxMissingCount,
                            'missing',
                            isDark
                          )}`}
                        >
                          <span>{item.keyword}</span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-black/10 dark:bg-white/10 tabular-nums">
                            ×{item.count}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {matchedKeywords.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        Top Matched Strengths
                      </h4>
                      <span className="text-[11px] font-mono text-ink-muted">
                        Strong signals
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {matchedKeywords.map((item) => (
                        <span
                          key={item.keyword}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-transform hover:scale-[1.03] ${getHeatChipStyle(
                            item.count,
                            maxMatchedCount,
                            'matched',
                            isDark
                          )}`}
                        >
                          <span>{item.keyword}</span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-black/10 dark:bg-white/10 tabular-nums">
                            ×{item.count}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Prioritized Weak Areas Action Grid */}
          {weakAreas.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-ink tracking-tight flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  Prioritized Action Plan
                </h3>
                <span className="text-xs font-mono text-ink-muted">
                  {weakAreas.length} focus {weakAreas.length === 1 ? 'area' : 'areas'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {weakAreas.map((area, idx) => {
                  const severity = getSeverityMeta(area.score);
                  const action = getActionLinkForArea(area);
                  return (
                    <SpotlightCard
                      key={`${area.area}-${idx}`}
                      className="surface-card-hover"
                    >
                      <div className="h-full p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${severity.cls}`}
                            >
                              {severity.label}
                            </span>
                            <span
                              className={`font-mono text-sm font-bold tabular-nums ${getScoreTextClass(
                                area.score
                              )}`}
                            >
                              {area.score}%
                            </span>
                          </div>
                          <div>
                            <h4 className="font-display text-sm font-bold text-ink">{area.area}</h4>
                            <p className="text-[11px] font-mono uppercase tracking-wide text-ink-muted mt-0.5">
                              {area.category}
                            </p>
                          </div>
                          <p className="text-xs text-ink-2 leading-relaxed">{area.recommendation}</p>
                        </div>

                        <div className="pt-3 border-t border-subtle flex items-center justify-between">
                          <div className="w-24 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${getScoreBarClass(area.score)}`}
                              style={{ width: `${Math.min(100, Math.max(0, area.score))}%` }}
                            />
                          </div>
                          <Link
                            to={action.to}
                            className="group inline-flex items-center gap-1 text-xs font-semibold text-brand hover:opacity-85 transition-opacity"
                          >
                            {action.label}
                            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                          </Link>
                        </div>
                      </div>
                    </SpotlightCard>
                  );
                })}
              </div>
            </section>
          )}

          {/* Polished Role Breakdown Table */}
          {byRole.length > 0 && (
            <section className="surface-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h3 className="font-display text-base font-bold text-ink tracking-tight">
                  Detailed Role Breakdown
                </h3>
                <Link
                  to="/interview"
                  className="text-xs font-semibold text-brand hover:opacity-80 inline-flex items-center gap-1"
                >
                  Practice a Role
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-ink-muted border-b border-subtle text-[11px] font-mono uppercase tracking-wider">
                      <th className="pb-3 pr-4 font-semibold">Role</th>
                      <th className="pb-3 pr-4 font-semibold">Sessions</th>
                      <th className="pb-3 pr-4 font-semibold">Avg Score</th>
                      <th className="pb-3 pr-4 font-semibold min-w-[140px]">Progress</th>
                      <th className="pb-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle/60">
                    {byRole.map((r) => (
                      <tr
                        key={r.role}
                        className="hover:bg-surface-2/40 transition-colors"
                      >
                        <td className="py-3.5 pr-4 font-semibold text-ink whitespace-nowrap">
                          {r.role}
                        </td>
                        <td className="py-3.5 pr-4 font-mono text-xs text-ink-2 tabular-nums">
                          {r.count}
                        </td>
                        <td className="py-3.5 pr-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-mono text-xs font-bold tabular-nums border ${getScorePillClass(
                              r.avgScore
                            )}`}
                          >
                            {r.avgScore}%
                          </span>
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="w-full bg-surface-2 rounded-full h-2 min-w-[90px] max-w-52 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ${getScoreBarClass(
                                r.avgScore
                              )}`}
                              style={{ width: `${Math.min(100, Math.max(0, r.avgScore))}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 text-right whitespace-nowrap">
                          <Link
                            to="/interview"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:opacity-80 transition-opacity"
                          >
                            Practice
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </PageTransition>
  );
}
