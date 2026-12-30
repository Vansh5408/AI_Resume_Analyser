import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  RotateCcw,
  ArrowRight,
  Terminal,
  Lightbulb,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getApiErrorMessage } from '../../services/api';
import { getScoreBarClass, getScoreTextClass, isValidObjectId } from '../../constants/options';
import ScoreRing from '../ScoreRing';
import SpotlightCard from '../SpotlightCard';
import AnimatedNumber from '../AnimatedNumber';
import Spinner from '../Spinner';
import ErrorBanner from '../ErrorBanner';

const BREAKDOWN_ITEMS = [
  { key: 'keywordScore', label: 'Keyword Match' },
  { key: 'sectionScore', label: 'Sections' },
  { key: 'actionVerbScore', label: 'Action Verbs' },
  { key: 'formattingScore', label: 'Formatting' },
  { key: 'lengthDensityScore', label: 'Length & Density' },
];

export default function ResumeRescorePanel({
  analysisId,
  initialText = '',
  originalScore = 0,
  originalBreakdown = {},
}) {
  const [resumeText, setResumeText] = useState(initialText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rescore, setRescore] = useState(null);
  const resultRef = useRef(null);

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
    if (!isValidObjectId(analysisId)) {
      setError('Invalid resume analysis reference.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post(`/resume/${encodeURIComponent(analysisId)}/rescore`, { resumeText: trimmed });
      setRescore(res.data?.data || null);
      toast.success('Updated ATS score calculated!');
      window.setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to re-score resume.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const trimmed = resumeText.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = trimmed.length;
  const isModified = resumeText !== (initialText || '');
  const delta = rescore?.delta ?? 0;

  return (
    <div className="space-y-5">
      {/* Editor Card */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-brand flex items-center justify-center flex-shrink-0">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-display font-bold text-ink tracking-tight">
                Interactive Re-Score Lab
              </h3>
              <p className="text-xs text-ink-muted mt-0.5 max-w-xl">
                Edit or paste revised resume text below to benchmark changes instantly against the
                same target job description.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-surface-2 border border-subtle text-ink-2 text-xs font-mono font-semibold tabular-nums">
              Baseline: <span className={getScoreTextClass(originalScore)}>{originalScore}%</span>
            </span>
          </div>
        </div>

        <ErrorBanner message={error} />

        <form onSubmit={handleRescore} className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rescore-textarea" className="font-semibold text-ink-2">
              Resume Draft (Plain Text)
            </label>
            {isModified && (
              <button
                type="button"
                onClick={() => setResumeText(initialText || '')}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-brand transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Restore Original
              </button>
            )}
          </div>

          <textarea
            id="rescore-textarea"
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            rows={11}
            maxLength={95000}
            placeholder="Paste your updated resume text here (at least 50 characters)..."
            className="input-field font-mono text-xs leading-relaxed bg-surface-2/70 resize-y"
            disabled={loading}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-ink-muted">
              <span>
                <span className="font-semibold text-ink">{wordCount.toLocaleString()}</span> words
              </span>
              <span aria-hidden="true">·</span>
              <span>{charCount.toLocaleString()} / 95,000 chars</span>
              {charCount > 0 && charCount < 50 && (
                <span className="text-amber-600 dark:text-amber-400">
                  ({50 - charCount} more needed)
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || charCount < 50}
              className="btn-primary inline-flex items-center gap-2 text-sm py-2.5 px-5"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Re-scoring" />
                  Scoring Draft...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Run Re-Score
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Results Banner */}
      <AnimatePresence>
        {rescore && (
          <motion.div
            ref={resultRef}
            key="rescore-results"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.3 }}
            className="space-y-5"
          >
            {/* Dramatic Before → After Comparison Banner */}
            <SpotlightCard className="p-6 sm:p-8">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-64 rounded-full blur-3xl ${
                  delta > 0
                    ? 'bg-emerald-500/15'
                    : delta < 0
                    ? 'bg-rose-500/15'
                    : 'bg-indigo-500/10'
                }`}
              />

              <div className="relative flex flex-col sm:flex-row items-center justify-around gap-8">
                <ScoreRing
                  score={rescore.originalScore}
                  size={112}
                  suffix="%"
                  label="Before"
                  subtitle="Original Scan"
                />

                <div className="flex flex-col items-center gap-2.5">
                  <div className="flex items-center gap-2 text-ink-muted">
                    <span className="hidden sm:block h-px w-8 bg-strong" />
                    <ArrowRight className="w-5 h-5" />
                    <span className="hidden sm:block h-px w-8 bg-strong" />
                  </div>

                  <motion.div
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-mono font-bold tabular-nums border shadow-sm ${
                      delta > 0
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                        : delta < 0
                        ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                        : 'bg-surface-2 border-subtle text-ink-2'
                    }`}
                  >
                    {delta > 0 ? (
                      <TrendingUp className="w-4 h-4" />
                    ) : delta < 0 ? (
                      <TrendingDown className="w-4 h-4" />
                    ) : (
                      <Minus className="w-4 h-4" />
                    )}
                    <span>
                      {delta > 0 ? '+' : delta < 0 ? '-' : ''}
                      <AnimatedNumber value={Math.abs(delta)} duration={650} suffix=" pts" />
                    </span>
                  </motion.div>

                  <span className="text-[11px] font-medium text-ink-muted">
                    {delta > 0
                      ? 'Strong improvement!'
                      : delta < 0
                      ? 'Score dipped vs baseline'
                      : 'No change in total score'}
                  </span>
                </div>

                <ScoreRing
                  score={rescore.newScore}
                  size={132}
                  suffix="%"
                  label="After"
                  subtitle="Revised Draft"
                />
              </div>
            </SpotlightCard>

            {/* 5-Factor Comparison Bars */}
            {rescore.breakdown && (
              <div className="surface-card p-5 space-y-4">
                <h4 className="text-sm font-display font-bold text-ink">
                  5-Factor Comparison Breakdown
                </h4>
                <div className="grid sm:grid-cols-2 gap-4">
                  {BREAKDOWN_ITEMS.map(({ key, label }) => {
                    const newVal = Math.min(100, Math.max(0, Number(rescore.breakdown[key]) || 0));
                    const prevVal =
                      typeof originalBreakdown?.[key] === 'number'
                        ? Math.min(100, Math.max(0, originalBreakdown[key]))
                        : null;
                    const factorDelta = prevVal !== null ? Math.round(newVal - prevVal) : null;

                    return (
                      <div key={key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink-2">{label}</span>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            {factorDelta !== null && factorDelta !== 0 && (
                              <span
                                className={`text-[11px] font-semibold ${
                                  factorDelta > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {factorDelta > 0 ? `+${factorDelta}` : factorDelta}
                              </span>
                            )}
                            <span className={`font-bold ${getScoreTextClass(newVal)}`}>
                              {newVal}%
                            </span>
                          </div>
                        </div>

                        <div className="relative h-2.5 w-full bg-surface-2 rounded-full overflow-hidden border border-subtle">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${newVal}%` }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className={`h-full rounded-full ${getScoreBarClass(newVal)}`}
                          />
                          {prevVal !== null && (
                            <span
                              title={`Baseline: ${prevVal}%`}
                              className="absolute top-0 bottom-0 w-0.5 bg-ink/50"
                              style={{ left: `${prevVal}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Newly Matched Keyword Celebration Chips */}
            {rescore.newlyMatchedKeywords?.length > 0 && (
              <div className="surface-card p-5 border-emerald-500/25 bg-emerald-500/[0.05] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-display font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    Newly Matched Keywords
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    +{rescore.newlyMatchedKeywords.length} gained
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {rescore.newlyMatchedKeywords.map((kw, idx) => (
                    <motion.span
                      key={kw}
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: Math.min(idx * 0.03, 0.4), duration: 0.2 }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-semibold"
                    >
                      <span aria-hidden="true">+</span>
                      {kw}
                    </motion.span>
                  ))}
                </div>
              </div>
            )}

            {/* Next Improvements */}
            {rescore.suggestions?.length > 0 && (
              <div className="surface-card p-5 space-y-3">
                <h4 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-brand" />
                  Next Suggested Improvements
                </h4>
                <ul className="space-y-2">
                  {rescore.suggestions.map((s, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-2/60 border border-subtle text-sm text-ink-2"
                    >
                      <span className="w-5 h-5 rounded-md bg-indigo-500/15 text-brand font-mono text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
