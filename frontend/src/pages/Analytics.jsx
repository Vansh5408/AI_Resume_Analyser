import { useEffect, useState, useCallback } from 'react';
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
import api, { getApiErrorMessage } from '../services/api';
import {
  ROLES,
  formatShortDate,
  formatDuration,
  getScoreTextClass,
  getScoreBarClass,
} from '../constants/options';
import { downloadTextFile, escapeCsvCell } from '../utils/download';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import EmptyState from '../components/EmptyState';
import { HiOutlineChartBar, HiOutlineDownload, HiOutlineExclamation } from 'react-icons/hi';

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

ChartJS.defaults.font.family = "'Inter', system-ui, -apple-system, sans-serif";
ChartJS.defaults.color = '#475569';

const RANGE_OPTIONS = [
  { value: 'all', label: 'All Time' },
  { value: '90d', label: '90 Days' },
  { value: '30d', label: '30 Days' },
];

// Disambiguate multiple entries on the same calendar day
function buildUniqueDateLabels(entries, getDate) {
  const counts = {};
  return entries.map((entry) => {
    const base = formatShortDate(getDate(entry));
    counts[base] = (counts[base] || 0) + 1;
    return counts[base] > 1 ? `${base} #${counts[base]}` : base;
  });
}

export default function Analytics() {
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

  if (loading && !overview) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" label="Loading analytics" />
        <p className="text-sm text-slate-500">Aggregating your career metrics...</p>
      </div>
    );
  }

  const resumes = overview?.resumes || {};
  const interviews = overview?.interviews || {};
  const weakAreas = overview?.weakAreas || [];
  const hasData = (resumes.total || 0) > 0 || (interviews.total || 0) > 0;

  // Interview Trend Line Chart
  const interviewTrend = [...(interviews.trend || [])].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  const interviewLineData = {
    labels: buildUniqueDateLabels(interviewTrend, (s) => s.date),
    datasets: [
      {
        label: 'Interview Score (%)',
        data: interviewTrend.map((s) => s.score),
        borderColor: '#2563eb',
        backgroundColor: 'rgba(37, 99, 235, 0.1)',
        fill: true,
        tension: 0.35,
        pointRadius: 5,
        pointHoverRadius: 7,
        pointBackgroundColor: '#2563eb',
      },
    ],
  };

  const interviewLineOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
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
      y: { min: 0, max: 100, ticks: { stepSize: 20 } },
    },
  };

  // ATS Breakdown Trend Line Chart
  const resumeTrend = [...(resumes.trend || [])].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  const atsTrendData = {
    labels: buildUniqueDateLabels(resumeTrend, (r) => r.date),
    datasets: [
      {
        label: 'ATS Score',
        data: resumeTrend.map((r) => r.atsScore),
        borderColor: '#16a34a',
        backgroundColor: 'rgba(22, 163, 74, 0.08)',
        fill: true,
        tension: 0.35,
        pointRadius: 4,
      },
      {
        label: 'Keywords',
        data: resumeTrend.map((r) => r.keywordScore),
        borderColor: '#2563eb',
        borderDash: [5, 4],
        fill: false,
        tension: 0.35,
        pointRadius: 3,
      },
      {
        label: 'Formatting',
        data: resumeTrend.map((r) => r.formattingScore),
        borderColor: '#7c3aed',
        borderDash: [3, 3],
        fill: false,
        tension: 0.35,
        pointRadius: 3,
      },
    ],
  };

  const atsTrendOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom' },
      tooltip: {
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0;
            const entry = resumeTrend[idx];
            return entry ? `${entry.fileName || 'Resume'} (${formatShortDate(entry.date)})` : '';
          },
        },
      },
    },
    scales: {
      y: { min: 0, max: 100, ticks: { stepSize: 20 } },
    },
  };

  // Role Performance Bar Chart (with full role names in tooltips)
  const byRole = interviews.byRole || [];
  const barChartData = {
    labels: byRole.map((r) => r.role),
    datasets: [
      {
        label: 'Average Score (%)',
        data: byRole.map((r) => r.avgScore),
        backgroundColor: ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0891b2', '#ea580c'],
        borderRadius: 6,
      },
    ],
  };

  const barChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => byRole[items[0]?.dataIndex ?? 0]?.role || '',
          label: (item) => {
            const row = byRole[item.dataIndex];
            return `Avg: ${item.parsed.y}% (${row?.count || 0} sessions)`;
          },
        },
      },
    },
    scales: {
      y: { min: 0, max: 100, ticks: { stepSize: 20 } },
      x: { ticks: { maxRotation: 30, minRotation: 0 } },
    },
  };

  // Interview 5-Axis Skill Radar
  const skills = interviews.skillAverages || {};
  const hasSkills = Object.values(skills).some((v) => Number(v) > 0);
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
        backgroundColor: 'rgba(37, 99, 235, 0.18)',
        borderColor: '#2563eb',
        borderWidth: 2,
        pointBackgroundColor: '#2563eb',
      },
    ],
  };

  const radarOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      r: {
        min: 0,
        max: 10,
        ticks: { stepSize: 2, backdropColor: 'transparent' },
      },
    },
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Performance Analytics</h1>
          <p className="text-slate-500 mt-1">
            Unified career readiness, keyword gaps, and interview skill breakdown
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Date range">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={range === opt.value}
                onClick={() => setRange(opt.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  range === opt.value
                    ? 'bg-primary-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter interviews by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="input-field !w-auto !py-2 text-xs font-medium"
          >
            <option value="">All Roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!hasData}
            className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            <HiOutlineDownload className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={() => loadAnalytics()} className="mb-6" />

      {!hasData && !error ? (
        <div className="card py-12">
          <EmptyState
            icon={<HiOutlineChartBar className="w-8 h-8" />}
            title="No analytics data for this filter"
            description="Complete a resume analysis or mock interview to unlock your trend charts, skill radar, and weak-area action plan."
            actionLabel="Analyze a Resume"
            actionTo="/resume-analyzer"
          />
        </div>
      ) : (
        <div className="space-y-8">
          {/* Readiness + KPIs */}
          <div className="grid grid-cols-1 lg:grid-cols-6 gap-5">
            <div className="card lg:col-span-2 flex flex-col sm:flex-row items-center gap-5 bg-gradient-to-br from-white to-primary-50/50 border-primary-100">
              <ScoreRing
                score={overview?.careerReadinessScore ?? 0}
                size={120}
                suffix="%"
                label="Career Readiness"
              />
              <div className="text-center sm:text-left space-y-1">
                <h2 className="text-base font-bold text-slate-900">Overall Score</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Weighted 45% average ATS score and 55% average completed interview score (0–100%).
                </p>
              </div>
            </div>

            <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="card text-center">
                <p className="text-xs text-slate-500">Resumes</p>
                <p className="text-2xl font-bold text-primary-700 tabular-nums mt-1">{resumes.total ?? 0}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Best: {resumes.bestAtsScore ?? 0}%</p>
              </div>
              <div className="card text-center">
                <p className="text-xs text-slate-500">Avg ATS</p>
                <p className={`text-2xl font-bold tabular-nums mt-1 ${getScoreTextClass(resumes.avgAtsScore ?? 0)}`}>
                  {resumes.total ? `${resumes.avgAtsScore ?? 0}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  KW: {resumes.avgKeywordScore ?? 0}% · Fmt: {resumes.avgFormattingScore ?? 0}%
                </p>
              </div>
              <div className="card text-center">
                <p className="text-xs text-slate-500">Interviews</p>
                <p className="text-2xl font-bold text-purple-700 tabular-nums mt-1">{interviews.completed ?? 0}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {interviews.inProgress ?? 0} in progress
                </p>
              </div>
              <div className="card text-center">
                <p className="text-xs text-slate-500">Avg Interview</p>
                <p className={`text-2xl font-bold tabular-nums mt-1 ${getScoreTextClass(interviews.avgScore ?? 0)}`}>
                  {interviews.completed ? `${interviews.avgScore ?? 0}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Practice: {formatDuration(interviews.totalPracticeSeconds)}
                </p>
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="grid lg:grid-cols-2 gap-6">
            {interviewTrend.length > 0 && (
              <div className="card">
                <h3 className="text-base font-bold text-slate-900 mb-3">Interview Score Trend</h3>
                <div className="relative h-72" role="img" aria-label="Line chart of interview score trend over time">
                  <Line data={interviewLineData} options={interviewLineOptions} />
                </div>
              </div>
            )}

            {resumeTrend.length > 0 && (
              <div className="card">
                <h3 className="text-base font-bold text-slate-900 mb-3">ATS Breakdown Trend</h3>
                <div className="relative h-72" role="img" aria-label="Line chart of ATS, keyword, and formatting scores over time">
                  <Line data={atsTrendData} options={atsTrendOptions} />
                </div>
              </div>
            )}

            {hasSkills && (
              <div className="card">
                <h3 className="text-base font-bold text-slate-900 mb-3">Interview Skill Radar (0–10)</h3>
                <div className="relative h-72" role="img" aria-label="Radar chart of accuracy, clarity, confidence, completeness, and depth averages">
                  <Radar data={radarData} options={radarOptions} />
                </div>
              </div>
            )}

            {byRole.length > 0 && (
              <div className="card">
                <h3 className="text-base font-bold text-slate-900 mb-3">Performance by Role</h3>
                <div className="relative h-72" role="img" aria-label="Bar chart of average interview scores by role">
                  <Bar data={barChartData} options={barChartOptions} />
                </div>
              </div>
            )}
          </div>

          {/* Weak Areas & Keyword Insights */}
          <div className="grid lg:grid-cols-2 gap-6">
            {weakAreas.length > 0 && (
              <div className="card">
                <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-1.5">
                  <HiOutlineExclamation className="w-5 h-5 text-amber-600" />
                  Focus Areas &amp; Recommendations
                </h3>
                <div className="space-y-3">
                  {weakAreas.map((area, idx) => (
                    <div key={`${area.area}-${idx}`} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{area.area}</span>
                        <span className={`text-xs font-bold tabular-nums ${getScoreTextClass(area.score)}`}>
                          {area.score}%
                        </span>
                      </div>
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">
                        {area.category}
                      </p>
                      <p className="text-xs text-slate-600">{area.recommendation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(resumes.topMissingKeywords?.length > 0 || resumes.topMatchedKeywords?.length > 0) && (
              <div className="card space-y-5">
                {resumes.topMissingKeywords?.length > 0 && (
                  <div>
                    <h3 className="text-base font-bold text-slate-900 mb-2.5">Top Recurring Missing Keywords</h3>
                    <div className="flex flex-wrap gap-2">
                      {resumes.topMissingKeywords.map((item) => (
                        <span
                          key={item.keyword}
                          className="px-2.5 py-1 rounded-full bg-red-50 text-red-800 border border-red-200 text-xs font-medium"
                        >
                          {item.keyword} <span className="font-bold">×{item.count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {resumes.topMatchedKeywords?.length > 0 && (
                  <div>
                    <h3 className="text-base font-bold text-slate-900 mb-2.5">Top Matched Strengths</h3>
                    <div className="flex flex-wrap gap-2">
                      {resumes.topMatchedKeywords.map((item) => (
                        <span
                          key={item.keyword}
                          className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium"
                        >
                          {item.keyword} <span className="font-bold">×{item.count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Role Breakdown Table */}
          {byRole.length > 0 && (
            <div className="card">
              <h3 className="text-base font-bold text-slate-900 mb-4">Detailed Role Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200 text-xs uppercase tracking-wide">
                      <th className="pb-3 pr-4 font-semibold">Role</th>
                      <th className="pb-3 pr-4 font-semibold">Interviews</th>
                      <th className="pb-3 pr-4 font-semibold">Avg Score</th>
                      <th className="pb-3 font-semibold min-w-[120px]">Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byRole.map((r) => (
                      <tr key={r.role} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4 font-medium text-slate-900">{r.role}</td>
                        <td className="py-3 pr-4 text-slate-600 tabular-nums">{r.count}</td>
                        <td className="py-3 pr-4">
                          <span className={`font-bold tabular-nums ${getScoreTextClass(r.avgScore)}`}>
                            {r.avgScore}%
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="w-full bg-slate-200 rounded-full h-2.5 min-w-[80px] max-w-44 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${getScoreBarClass(r.avgScore)}`}
                              style={{ width: `${Math.min(100, Math.max(0, r.avgScore))}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
