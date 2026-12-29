import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api, { getApiErrorMessage } from '../services/api';
import {
  formatDate,
  getScoreTextClass,
  getResourceId,
} from '../constants/options';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import EmptyState from '../components/EmptyState';
import {
  HiOutlineDocumentText,
  HiOutlineChatAlt2,
  HiOutlineChartBar,
  HiOutlineTrendingUp,
  HiOutlineArrowRight,
  HiOutlineAdjustments,
} from 'react-icons/hi';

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

  const latestAts = resumeHistory.length > 0 ? resumeHistory[0].atsScore : null;
  const latestCompletedInterview = interviewHistory.find((i) => i.status === 'completed');
  const latestInterviewScore = latestCompletedInterview?.overallScore ?? null;
  const completedCount =
    overview?.interviews?.completed ??
    interviewHistory.filter((i) => i.status === 'completed').length;
  const readinessScore = overview?.careerReadinessScore ?? 0;

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" label="Loading dashboard..." />
        <p className="text-sm text-slate-500">Loading your career overview...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">
            Welcome back, <span className="gradient-text">{user?.name}</span>
          </h1>
          <p className="text-slate-500 mt-1">
            Here&apos;s your career preparation overview and recent activity.
          </p>
        </div>
        <Link
          to="/profile"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-primary-700 bg-white border border-slate-200 rounded-lg px-3.5 py-2 transition-colors self-start sm:self-auto"
        >
          <HiOutlineAdjustments className="w-4 h-4" />
          {user?.targetRole ? `${user.targetRole}${user.experienceLevel ? ` · ${user.experienceLevel}` : ''}` : 'Set Target Role'}
        </Link>
      </div>

      <ErrorBanner
        message={error}
        onRetry={() => loadDashboardData()}
        className="mb-6"
      />

      {/* Readiness + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 mb-10">
        <div className="card lg:col-span-1 flex flex-col items-center justify-center bg-gradient-to-br from-white to-primary-50/50 border-primary-100">
          <ScoreRing score={readinessScore} size={96} suffix="%" label="Career Readiness" />
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-5">
          <div className="card flex items-center gap-3.5">
            <div className="w-11 h-11 bg-blue-100 text-blue-700 rounded-xl flex items-center justify-center flex-shrink-0">
              <HiOutlineDocumentText className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Resumes</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{resumeTotal}</p>
            </div>
          </div>

          <div className="card flex items-center gap-3.5">
            <div className="w-11 h-11 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center flex-shrink-0">
              <HiOutlineTrendingUp className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Latest ATS</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">
                {latestAts !== null ? `${latestAts}%` : '—'}
              </p>
            </div>
          </div>

          <div className="card flex items-center gap-3.5">
            <div className="w-11 h-11 bg-purple-100 text-purple-700 rounded-xl flex items-center justify-center flex-shrink-0">
              <HiOutlineChatAlt2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Interviews Done</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{completedCount}</p>
            </div>
          </div>

          <div className="card flex items-center gap-3.5">
            <div className="w-11 h-11 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center flex-shrink-0">
              <HiOutlineChartBar className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Latest Interview</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">
                {latestInterviewScore !== null ? `${latestInterviewScore}%` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid md:grid-cols-3 gap-6 mb-10">
        <div className="card bg-gradient-to-br from-primary-50 to-blue-50 border-primary-100 flex flex-col">
          <h2 className="text-lg font-bold text-slate-900 mb-2">Resume Analyzer</h2>
          <p className="text-sm text-slate-600 mb-5 flex-1">
            Upload a PDF resume, check ATS compatibility, re-score edits, and generate tailored cover letters.
          </p>
          <Link to="/resume-analyzer" className="btn-primary inline-flex items-center justify-center gap-2 text-sm">
            Analyze Resume
            <HiOutlineArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="card bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-100 flex flex-col">
          <h2 className="text-lg font-bold text-slate-900 mb-2">Interview Simulator</h2>
          <p className="text-sm text-slate-600 mb-5 flex-1">
            Practice standard or resume-tailored mock interviews with voice input and 5-axis AI scoring.
          </p>
          <Link to="/interview" className="btn-success inline-flex items-center justify-center gap-2 text-sm">
            Start Interview
            <HiOutlineArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="card bg-gradient-to-br from-indigo-50 to-purple-50 border-indigo-100 flex flex-col">
          <h2 className="text-lg font-bold text-slate-900 mb-2">Performance Analytics</h2>
          <p className="text-sm text-slate-600 mb-5 flex-1">
            Inspect ATS and interview trends, recurring missing keywords, skill radar, and weak areas.
          </p>
          <Link
            to="/analytics"
            className="btn-secondary inline-flex items-center justify-center gap-2 text-sm border-indigo-200 text-indigo-700 hover:bg-indigo-50"
          >
            View Analytics
            <HiOutlineArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Resume History */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-slate-900">Recent Resume Analyses</h3>
            <Link to="/resume-analyzer" className="text-xs font-semibold text-primary-700 hover:underline">
              Open Analyzer
            </Link>
          </div>
          {resumeHistory.length === 0 ? (
            <EmptyState
              icon={<HiOutlineDocumentText className="w-7 h-7" />}
              title="No resume analyses yet"
              description="Upload your first PDF resume and job description to get instant ATS scoring."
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
                    className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-lg border border-slate-100 hover:bg-slate-100 hover:border-slate-200 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800 truncate" title={r.fileName}>
                        {r.fileName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDate(r.createdAt)}
                        {r.hasImprovedVersion ? ' · Enhanced' : ''}
                      </p>
                    </div>
                    <span className={`text-lg font-bold tabular-nums flex-shrink-0 ${getScoreTextClass(r.atsScore)}`}>
                      {r.atsScore}%
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Interview History */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-slate-900">Recent Interviews</h3>
            <Link to="/interview" className="text-xs font-semibold text-primary-700 hover:underline">
              New Session
            </Link>
          </div>
          {interviewHistory.length === 0 ? (
            <EmptyState
              icon={<HiOutlineChatAlt2 className="w-7 h-7" />}
              title="No interviews taken yet"
              description="Practice realistic questions tailored to your role and track every score."
              actionLabel="Start Mock Interview"
              actionTo="/interview"
            />
          ) : (
            <div className="space-y-2.5">
              {interviewHistory.map((i) => {
                const iid = getResourceId(i);
                return (
                  <Link
                    to={iid ? `/interview/${iid}` : '/interview'}
                    key={iid || `${i.role}-${i.createdAt}`}
                    className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-lg border border-slate-100 hover:bg-slate-100 hover:border-slate-200 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800 truncate">{i.role}</p>
                        {i.mode === 'resume-tailored' && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-100 text-indigo-700 rounded flex-shrink-0">
                            Tailored
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {i.experienceLevel} · {formatDate(i.createdAt)}
                        {typeof i.answeredCount === 'number' && typeof i.totalQuestions === 'number'
                          ? ` · ${i.answeredCount}/${i.totalQuestions} answered`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {i.status === 'completed' ? (
                        <span className={`text-lg font-bold tabular-nums ${getScoreTextClass(i.overallScore)}`}>
                          {i.overallScore ?? 0}%
                        </span>
                      ) : (
                        <span className="text-xs bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full font-semibold">
                          Resume
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
