import { useEffect, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Sparkles,
  Mail,
  Clock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getApiErrorMessage } from '../../services/api';
import {
  formatDate,
  getScoreTextClass,
  getResourceId,
  isValidObjectId,
} from '../../constants/options';
import AiModeBadge from '../AiModeBadge';
import ErrorBanner from '../ErrorBanner';
import EmptyState from '../EmptyState';
import { Skeleton } from '../Skeleton';

const SCORE_FILTERS = [
  { value: '', label: 'Any Score' },
  { value: '40', label: '40%+' },
  { value: '60', label: '60%+' },
  { value: '80', label: '80%+' },
];

function getScorePillTone(score) {
  const num = Number(score) || 0;
  if (num >= 75) {
    return 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300';
  }
  if (num >= 55) {
    return 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300';
  }
  if (num >= 35) {
    return 'bg-orange-500/10 border-orange-500/25 text-orange-700 dark:text-orange-300';
  }
  return 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300';
}

export default function ResumeHistoryDrawer({
  open,
  onClose,
  activeId,
  onSelect,
  onDeleted,
  onCountChange,
}) {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });
  const [query, setQuery] = useState('');
  const [minScore, setMinScore] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const reqSeqRef = useRef(0);
  const abortRef = useRef(null);

  const fetchHistory = useCallback(
    async (page = 1, search = '', min = '') => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++reqSeqRef.current;

      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page), limit: '10' });
        if (search.trim()) params.set('q', search.trim());
        if (min !== '') params.set('minScore', String(min));

        const res = await api.get(`/resume/history?${params.toString()}`, {
          signal: controller.signal,
        });
        if (reqId !== reqSeqRef.current) return;

        const rows = res.data?.data || [];
        const nextPagination = res.data?.pagination || {
          page,
          limit: 10,
          total: rows.length,
          pages: 1,
        };
        setItems(rows);
        setPagination(nextPagination);
        if (onCountChange && !search.trim() && min === '') {
          onCountChange(nextPagination.total ?? rows.length);
        }
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        if (reqId !== reqSeqRef.current) return;
        setError(getApiErrorMessage(err, 'Failed to load resume history.'));
      } finally {
        if (reqId === reqSeqRef.current) setLoading(false);
      }
    },
    [onCountChange]
  );

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      fetchHistory(1, query, minScore);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, query, minScore, fetchHistory]);

  useEffect(() => {
    if (!open) {
      if (abortRef.current) abortRef.current.abort();
      setConfirmDeleteId(null);
      return undefined;
    }

    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handleDelete = async (id) => {
    if (!isValidObjectId(id)) {
      toast.error('Invalid analysis identifier.');
      return;
    }
    setDeletingId(id);
    try {
      await api.delete(`/resume/${encodeURIComponent(id)}`);
      toast.success('Analysis deleted.');
      setConfirmDeleteId(null);
      if (onDeleted) onDeleted(id);
      const nextPage = items.length === 1 && pagination.page > 1 ? pagination.page - 1 : pagination.page;
      fetchHistory(nextPage, query, minScore);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete analysis.'));
    } finally {
      setDeletingId(null);
    }
  };

  const hasActiveFilters = Boolean(query.trim()) || minScore !== '';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Saved resume analyses"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Slide-out Glass Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.9 }}
            className="relative w-full max-w-md h-full glass-strong bg-surface/95 border-l border-subtle shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-brand flex items-center justify-center flex-shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-display font-bold text-ink tracking-tight">
                    Saved Analyses
                  </h2>
                  <p className="text-xs text-ink-muted font-mono tabular-nums">
                    {pagination.total} {pagination.total === 1 ? 'record' : 'records'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost !p-2 rounded-xl text-ink-2 hover:text-ink"
                aria-label="Close history drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search & Min-Score Filter Pills */}
            <div className="p-4 border-b border-subtle bg-surface-2/60 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by filename..."
                  aria-label="Search resume filename"
                  className="input-field !py-2.5 pl-10 pr-9 text-sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-ink-muted hover:text-ink"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center flex-wrap gap-1.5" role="group" aria-label="Minimum ATS score filter">
                {SCORE_FILTERS.map((filter) => {
                  const active = minScore === filter.value;
                  return (
                    <button
                      key={filter.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMinScore(filter.value)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium font-mono border transition-all ${
                        active
                          ? 'bg-brand-600 text-white border-brand-500 shadow-sm'
                          : 'bg-surface border-subtle text-ink-2 hover:border-strong hover:text-ink'
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setMinScore('');
                    }}
                    className="ml-auto text-xs font-medium text-ink-muted hover:text-brand transition-colors"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              <ErrorBanner
                message={error}
                onRetry={() => fetchHistory(pagination.page, query, minScore)}
              />

              {loading ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading saved analyses">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl border border-subtle bg-surface space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-2 flex-1">
                          <Skeleton className="h-4 w-3/4 rounded-md" />
                          <Skeleton className="h-3 w-1/2 rounded-md" />
                        </div>
                        <Skeleton className="h-9 w-14 rounded-xl" />
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-subtle">
                        <Skeleton className="h-3 w-28 rounded-md" />
                        <Skeleton className="h-5 w-5 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <EmptyState
                  icon={<FileText className="w-6 h-6" />}
                  title={hasActiveFilters ? 'No matching analyses' : 'No saved analyses yet'}
                  description={
                    hasActiveFilters
                      ? 'Try clearing your filename search or lowering the minimum score filter.'
                      : 'Upload a PDF resume and job description to build your analysis history.'
                  }
                  actionLabel={hasActiveFilters ? 'Clear Filters' : undefined}
                  onAction={
                    hasActiveFilters
                      ? () => {
                          setQuery('');
                          setMinScore('');
                        }
                      : undefined
                  }
                />
              ) : (
                <AnimatePresence initial={false}>
                  {items.map((item) => {
                    const id = getResourceId(item);
                    const isSelected = Boolean(id && id === activeId);
                    const hasAiFlags =
                      typeof item.aiPowered === 'boolean' || typeof item.usedFallback === 'boolean';

                    return (
                      <motion.div
                        key={id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.18 }}
                        className={`group rounded-2xl border p-3.5 transition-all ${
                          isSelected
                            ? 'bg-indigo-500/[0.08] border-brand/40 shadow-sm'
                            : 'bg-surface border-subtle hover:border-strong hover:bg-elevated/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              onSelect(id);
                              onClose();
                            }}
                            className="text-left flex-1 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText
                                className={`w-4 h-4 flex-shrink-0 ${
                                  isSelected ? 'text-brand' : 'text-ink-muted'
                                }`}
                              />
                              <p
                                className="text-sm font-semibold text-ink truncate"
                                title={item.fileName}
                              >
                                {item.fileName}
                              </p>
                            </div>
                            <p className="text-xs text-ink-muted mt-1 pl-6">
                              {formatDate(item.createdAt)}
                            </p>

                            {/* Feature chips */}
                            {(hasAiFlags || item.hasImprovedVersion || item.coverLetterCount > 0) && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-2 pl-6">
                                {hasAiFlags && (
                                  <AiModeBadge
                                    aiPowered={item.aiPowered}
                                    usedFallback={item.usedFallback}
                                    className="!py-0.5 !px-2 !text-[10px]"
                                  />
                                )}
                                {item.hasImprovedVersion && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                                    <Sparkles className="w-2.5 h-2.5" />
                                    Enhanced
                                  </span>
                                )}
                                {item.coverLetterCount > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
                                    <Mail className="w-2.5 h-2.5" />
                                    {item.coverLetterCount} CL
                                  </span>
                                )}
                              </div>
                            )}
                          </button>

                          {/* Mini Score Badge */}
                          <div
                            className={`flex-shrink-0 min-w-[54px] px-2 py-1.5 rounded-xl border text-center ${getScorePillTone(
                              item.atsScore
                            )}`}
                          >
                            <span
                              className={`block text-sm font-bold font-mono tabular-nums leading-none ${getScoreTextClass(
                                item.atsScore
                              )}`}
                            >
                              {item.atsScore}%
                            </span>
                            <span className="block text-[9px] uppercase tracking-wider opacity-75 mt-0.5">
                              ATS
                            </span>
                          </div>
                        </div>

                        {/* Footer */}
                        <div className="mt-3 pt-2.5 border-t border-subtle flex items-center justify-between gap-2 text-xs">
                          <span className="text-ink-muted font-mono tabular-nums">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {item.matchedKeywordsCount ?? 0}
                            </span>{' '}
                            matched ·{' '}
                            <span className="text-rose-600 dark:text-rose-400">
                              {item.missingKeywordsCount ?? 0}
                            </span>{' '}
                            missing
                          </span>

                          <AnimatePresence mode="wait" initial={false}>
                            {confirmDeleteId === id ? (
                              <motion.div
                                key="confirm"
                                initial={{ opacity: 0, x: 6 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 6 }}
                                transition={{ duration: 0.14 }}
                                className="flex items-center gap-1.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleDelete(id)}
                                  disabled={deletingId === id}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 transition-colors disabled:opacity-50"
                                >
                                  {deletingId === id ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-md text-[11px] font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors"
                                >
                                  Cancel
                                </button>
                              </motion.div>
                            ) : (
                              <motion.button
                                key="trash"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                type="button"
                                onClick={() => setConfirmDeleteId(id)}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                aria-label={`Delete ${item.fileName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </motion.button>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>

            {/* Pagination */}
            {pagination.pages > 1 && (
              <div className="px-4 py-3 border-t border-subtle bg-surface-2/60 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => fetchHistory(pagination.page - 1, query, minScore)}
                  disabled={pagination.page <= 1 || loading}
                  className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono text-ink-2 tabular-nums">
                  Page <span className="font-semibold text-ink">{pagination.page}</span> of{' '}
                  {pagination.pages}
                </span>
                <button
                  type="button"
                  onClick={() => fetchHistory(pagination.page + 1, query, minScore)}
                  disabled={pagination.page >= pagination.pages || loading}
                  className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
