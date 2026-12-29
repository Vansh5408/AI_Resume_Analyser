import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api, { getApiErrorMessage } from '../../services/api';
import { getScoreBarClass, getScoreTextClass } from '../../constants/options';
import ScoreRing from '../ScoreRing';
import Spinner from '../Spinner';
import ErrorBanner from '../ErrorBanner';
import { HiOutlineRefresh, HiOutlineTrendingUp } from 'react-icons/hi';

const BREAKDOWN_ITEMS = [
  { key: 'keywordScore', label: 'Keywords' },
  { key: 'formattingScore', label: 'Formatting' },
  { key: 'sectionScore', label: 'Sections' },
  { key: 'actionVerbScore', label: 'Action Verbs' },
  { key: 'lengthDensityScore', label: 'Length & Density' },
];

export default function ResumeRescorePanel({ analysisId, initialText = '', originalScore = 0 }) {
  const [resumeText, setResumeText] = useState(initialText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rescore, setRescore] = useState(null);

  useEffect(() => {
    setResumeText(initialText || '');
    setRescore(null);
    setError('');
  }, [analysisId, initialText]);

  const handleRescore = async (e) => {
    e.preventDefault();
    setError('');
    const trimmed = resumeText.trim();
    if (trimmed.length < 50) {
      setError('Please enter at least 50 characters of resume text to re-score.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post(`/resume/${analysisId}/rescore`, { resumeText: trimmed });
      setRescore(res.data?.data || null);
      toast.success('Updated ATS score calculated!');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to re-score resume.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const delta = rescore?.delta ?? 0;

  return (
    <div className="space-y-5 animate-slide-up">
      <div className="card">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Instant Re-Score Sandbox</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste your revised resume text below to test how your changes impact the ATS score against the same job description.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold flex-shrink-0">
            Original: {originalScore}%
          </span>
        </div>

        <ErrorBanner message={error} className="mb-3" />

        <form onSubmit={handleRescore} className="space-y-3">
          <label htmlFor="rescore-textarea" className="sr-only">
            Updated resume text
          </label>
          <textarea
            id="rescore-textarea"
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            rows={10}
            maxLength={50000}
            placeholder="Paste your edited resume text here (at least 50 characters)..."
            className="input-field text-xs font-mono leading-relaxed"
            disabled={loading}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {resumeText.trim().length} / 50,000 characters
            </span>
            <button
              type="submit"
              disabled={loading || resumeText.trim().length < 50}
              className="btn-primary inline-flex items-center gap-2 text-sm py-2 px-5"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Re-scoring" />
                  Scoring...
                </>
              ) : (
                <>
                  <HiOutlineRefresh className="w-4 h-4" />
                  Calculate New Score
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {rescore && (
        <div className="card border-primary-200 space-y-5 animate-slide-up">
          <div className="flex flex-wrap items-center justify-around gap-6 pb-4 border-b border-slate-100">
            <ScoreRing score={rescore.originalScore} size={96} suffix="%" label="Original" />
            <div className="text-center">
              <HiOutlineTrendingUp
                className={`w-6 h-6 mx-auto mb-1 ${delta >= 0 ? 'text-emerald-600' : 'text-red-600'}`}
              />
              <span
                className={`inline-block px-3 py-1 rounded-full text-sm font-bold tabular-nums ${
                  delta > 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : delta < 0
                    ? 'bg-red-100 text-red-800'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {delta > 0 ? `+${delta}` : delta} pts
              </span>
            </div>
            <ScoreRing score={rescore.newScore} size={108} suffix="%" label="New Score" />
          </div>

          {rescore.breakdown && (
            <div className="grid sm:grid-cols-2 gap-3">
              {BREAKDOWN_ITEMS.map(({ key, label }) => {
                const val = rescore.breakdown[key] ?? 0;
                return (
                  <div key={key}>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="text-slate-600">{label}</span>
                      <span className={getScoreTextClass(val)}>{val}%</span>
                    </div>
                    <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${getScoreBarClass(val)}`} style={{ width: `${val}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {rescore.newlyMatchedKeywords?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-emerald-700 mb-2">
                Newly Matched Keywords ({rescore.newlyMatchedKeywords.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {rescore.newlyMatchedKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold"
                  >
                    + {kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {rescore.suggestions?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-2">
                Next Improvements
              </h4>
              <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                {rescore.suggestions.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
