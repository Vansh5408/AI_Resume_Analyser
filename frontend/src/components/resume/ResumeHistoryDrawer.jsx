import { useEffect, useState, useCallback } from 'react';
import api, { getApiErrorMessage } from '../../services/api';
import { formatDate, getScoreTextClass, getResourceId } from '../../constants/options';
import toast from 'react-hot-toast';
import Spinner from '../Spinner';
import ErrorBanner from '../ErrorBanner';
import {
  HiOutlineX,
  HiOutlineSearch,
  HiOutlineTrash,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineDocumentText,
} from 'react-icons/hi';

export default function ResumeHistoryDrawer({ open, onClose, activeId, onSelect, onDeleted }) {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });
  const [query, setQuery] = useState('');
  const [minScore, setMinScore] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const fetchHistory = useCallback(async (page = 1, search = '', min = '') => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '10' });
      if (search.trim()) params.set('q', search.trim());
      if (min !== '') params.set('minScore', String(min));

      const res = await api.get(`/resume/history?${params.toString()}`);
      setItems(res.data?.data || []);
      setPagination(
        res.data?.pagination || { page, limit: 10, total: (res.data?.data || []).length, pages: 1 }
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load resume history.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      fetchHistory(1, query, minScore);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, query, minScore, fetchHistory]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await api.delete(`/resume/${id}`);
      toast.success('Analysis deleted.');
      setConfirmDeleteId(null);
      if (onDeleted) onDeleted(id);
      fetchHistory(pagination.page, query, minScore);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete analysis.'));
    } finally {
      setDeletingId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" role="dialog" aria-modal="true" aria-label="Saved resume analyses">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Saved Analyses</h2>
            <p className="text-xs text-slate-500">{pagination.total} total</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close history drawer"
          >
            <HiOutlineX className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 border-b border-slate-100 space-y-2.5 bg-slate-50">
          <div className="relative">
            <HiOutlineSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search filename..."
              aria-label="Search resume filename"
              className="input-field !py-2 pl-9 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="min-score-filter" className="text-xs font-medium text-slate-600 flex-shrink-0">
              Min ATS Score:
            </label>
            <select
              id="min-score-filter"
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
              className="input-field !py-1.5 text-xs"
            >
              <option value="">Any score</option>
              <option value="80">80%+</option>
              <option value="60">60%+</option>
              <option value="40">40%+</option>
            </select>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <ErrorBanner message={error} onRetry={() => fetchHistory(pagination.page, query, minScore)} />
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2">
              <Spinner size="md" label="Loading saved analyses" />
              <span className="text-xs text-slate-500">Loading history...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <HiOutlineDocumentText className="w-10 h-10 mx-auto mb-2 opacity-60" />
              <p className="text-sm">No saved analyses match your filter.</p>
            </div>
          ) : (
            items.map((item) => {
              const id = getResourceId(item);
              const isSelected = id && id === activeId;
              return (
                <div
                  key={id}
                  className={`p-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-primary-50 border-primary-300'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(id);
                        onClose();
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <p className="text-sm font-semibold text-slate-800 truncate" title={item.fileName}>
                        {item.fileName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDate(item.createdAt)}
                        {item.hasImprovedVersion ? ' · Enhanced' : ''}
                        {item.coverLetterCount > 0 ? ` · ${item.coverLetterCount} CL` : ''}
                      </p>
                    </button>
                    <span className={`text-base font-bold tabular-nums flex-shrink-0 ${getScoreTextClass(item.atsScore)}`}>
                      {item.atsScore}%
                    </span>
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {item.matchedKeywordsCount ?? 0} matched · {item.missingKeywordsCount ?? 0} missing
                    </span>
                    {confirmDeleteId === id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDelete(id)}
                          disabled={deletingId === id}
                          className="text-red-700 font-semibold hover:underline"
                        >
                          {deletingId === id ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-slate-500 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(id)}
                        className="text-slate-400 hover:text-red-600 p-1 rounded"
                        aria-label={`Delete ${item.fileName}`}
                      >
                        <HiOutlineTrash className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <button
              type="button"
              onClick={() => fetchHistory(pagination.page - 1, query, minScore)}
              disabled={pagination.page <= 1 || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <HiOutlineChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <span>
              Page {pagination.page} of {pagination.pages}
            </span>
            <button
              type="button"
              onClick={() => fetchHistory(pagination.page + 1, query, minScore)}
              disabled={pagination.page >= pagination.pages || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <HiOutlineChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
