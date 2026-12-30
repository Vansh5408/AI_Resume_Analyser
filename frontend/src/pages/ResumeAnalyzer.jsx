import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  FileText,
  FileCheck2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  Download,
  Printer,
  Clock,
  X,
  MessageSquare,
  Mail,
  RefreshCw,
  ChevronRight,
  Plus,
  ArrowLeft,
  ShieldCheck,
  Target,
  Zap,
  ListChecks,
  Check,
  BarChart3,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../services/api';
import {
  formatSectionLabel,
  formatDate,
  getScoreBarClass,
  getScoreTextClass,
  getResourceId,
  isValidObjectId,
} from '../constants/options';
import { triggerBlobDownload, sanitizeFilename } from '../utils/download';
import ScoreRing from '../components/ScoreRing';
import SpotlightCard from '../components/SpotlightCard';
import SegmentedControl from '../components/SegmentedControl';
import AnimatedNumber from '../components/AnimatedNumber';
import PageTransition from '../components/PageTransition';
import { Skeleton, SkeletonCard } from '../components/Skeleton';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import AiModeBadge from '../components/AiModeBadge';
import ResumeHistoryDrawer from '../components/resume/ResumeHistoryDrawer';
import ResumeEnhancerPanel from '../components/resume/ResumeEnhancerPanel';
import ResumeRescorePanel from '../components/resume/ResumeRescorePanel';
import CoverLetterPanel from '../components/resume/CoverLetterPanel';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MIN_JD_LEN = 20;
const MAX_JD_LEN = 15000;

const ALLOWED_EXPORT_FORMATS = new Set(['md', 'txt', 'json']);

const FACTOR_META = [
  { label: 'Keyword Match', key: 'keywordScore', weight: '40%', hint: 'JD skill & term alignment' },
  { label: 'Sections', key: 'sectionScore', weight: '20%', hint: 'Core resume structure' },
  { label: 'Action Verbs', key: 'actionVerbScore', weight: '15%', hint: 'Impact-led phrasing' },
  { label: 'Formatting', key: 'formattingScore', weight: '15%', hint: 'ATS readability & bullets' },
  { label: 'Length & Density', key: 'lengthDensityScore', weight: '10%', hint: 'Optimal depth & metrics' },
];

function getScoreTier(score) {
  const num = Number(score) || 0;
  if (num >= 80) return { label: 'Interview Ready', glow: 'bg-emerald-500/15', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' };
  if (num >= 60) return { label: 'Competitive Fit', glow: 'bg-amber-500/15', badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25' };
  if (num >= 40) return { label: 'Needs Tuning', glow: 'bg-orange-500/15', badge: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25' };
  return { label: 'High Gap Risk', glow: 'bg-rose-500/15', badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25' };
}

function getJdReadiness(length) {
  if (length === 0) return { pct: 0, label: 'Empty', bar: 'bg-strong', text: 'text-ink-muted' };
  if (length < MIN_JD_LEN) {
    return {
      pct: Math.max(6, Math.round((length / MIN_JD_LEN) * 18)),
      label: `Too short (+${MIN_JD_LEN - length})`,
      bar: 'bg-rose-500',
      text: 'text-rose-600 dark:text-rose-400',
    };
  }
  if (length < 250) return { pct: 42, label: 'Basic', bar: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' };
  if (length < 700) return { pct: 74, label: 'Strong', bar: 'bg-indigo-500', text: 'text-brand' };
  return { pct: 100, label: 'Optimal', bar: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' };
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function hasPdfMagicBytes(file) {
  try {
    const buffer = await file.slice(0, 8).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 8) return false;
    const header = String.fromCharCode(...bytes);
    return /^%PDF-[12]\.\d/.test(header);
  } catch {
    return false;
  }
}

function ExpandableChipList({
  items = [],
  initialCount = 20,
  chipClass,
  emptyText,
  interactiveSet,
  onToggleItem,
}) {
  const [expanded, setExpanded] = useState(false);
  const safeItems = Array.isArray(items) ? items : [];

  if (safeItems.length === 0) {
    return emptyText ? <p className="text-xs text-ink-muted italic">{emptyText}</p> : null;
  }

  const visible = expanded ? safeItems : safeItems.slice(0, initialCount);
  const hiddenCount = safeItems.length - initialCount;

  return (
    <div className="flex flex-wrap gap-2">
      {visible.map((item) => {
        const isChecked = interactiveSet?.has(item);
        if (onToggleItem) {
          return (
            <button
              key={item}
              type="button"
              onClick={() => onToggleItem(item)}
              aria-pressed={isChecked}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-all ${
                isChecked
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 line-through opacity-80'
                  : chipClass
              }`}
              title={isChecked ? 'Click to unmark as added' : 'Click to mark as added to your resume'}
            >
              {isChecked ? (
                <Check className="w-3 h-3 flex-shrink-0" />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-50 flex-shrink-0" />
              )}
              {item}
            </button>
          );
        }
        return (
          <span
            key={item}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border ${chipClass}`}
          >
            {item}
          </span>
        );
      })}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="px-2.5 py-1 text-xs font-semibold font-mono rounded-full bg-surface-2 border border-subtle text-ink-2 hover:text-ink hover:border-strong transition-colors"
        >
          {expanded ? 'Show less' : `+${hiddenCount} more`}
        </button>
      )}
    </div>
  );
}

export default function ResumeAnalyzer() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();

  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [formError, setFormError] = useState('');
  const [validatingFile, setValidatingFile] = useState(false);

  const [result, setResult] = useState(null);
  const [improvedResume, setImprovedResume] = useState(null);
  const [improvingResume, setImprovingResume] = useState(false);
  const [coverLetters, setCoverLetters] = useState([]);
  const [checkedKeywords, setCheckedKeywords] = useState(() => new Set());
  const [activeTab, setActiveTab] = useState('analysis'); // analysis | enhance | rescore | cover-letter
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCount, setHistoryCount] = useState(null);
  const [exporting, setExporting] = useState('');

  const fileInputRef = useRef(null);
  const requestCounterRef = useRef(0);
  const fileCheckCounterRef = useRef(0);

  const hydrateResult = useCallback((data) => {
    setResult(data);
    setImprovedResume(data?.improvedVersion || null);
    setCoverLetters(Array.isArray(data?.coverLetters) ? data.coverLetters : []);
    setCheckedKeywords(new Set());
    if (data?.jobDescription) {
      setJobDescription(data.jobDescription);
    }
    setActiveTab('analysis');
    setShowUploadForm(false);
    setLoadError('');
  }, []);

  // Lightweight history total fetch for header pill
  const refreshHistoryCount = useCallback(async () => {
    try {
      const res = await api.get('/resume/history?page=1&limit=1');
      const total = res.data?.pagination?.total;
      if (typeof total === 'number') setHistoryCount(total);
    } catch {
      // Non-critical indicator; fail silently
    }
  }, []);

  useEffect(() => {
    refreshHistoryCount();
  }, [refreshHistoryCount]);

  // Load saved analysis when route param :id changes
  useEffect(() => {
    if (!routeId) return undefined;
    const currentId = getResourceId(result);
    if (reloadNonce === 0 && currentId && currentId === routeId) return undefined;

    if (!isValidObjectId(routeId)) {
      setResult(null);
      setImprovedResume(null);
      setCoverLetters([]);
      setCheckedKeywords(new Set());
      setLoadingSaved(false);
      setLoadError('Invalid resume analysis identifier.');
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingSaved(true);
    setLoadError('');

    api
      .get(`/resume/${encodeURIComponent(routeId)}`, { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        hydrateResult(res.data?.data || null);
      })
      .catch((err) => {
        if (!active || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setResult(null);
        setImprovedResume(null);
        setCoverLetters([]);
        setCheckedKeywords(new Set());
        const msg = getApiErrorMessage(err, 'Could not load the requested resume analysis.');
        setLoadError(msg);
      })
      .finally(() => {
        if (active) setLoadingSaved(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [routeId, reloadNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateAndSetFile = async (selected) => {
    if (!selected) return;
    const checkId = ++fileCheckCounterRef.current;

    const hasPdfExt = Boolean(selected.name?.toLowerCase().endsWith('.pdf'));
    const hasAllowedMime = !selected.type || selected.type === 'application/pdf';
    if (!hasPdfExt || !hasAllowedMime) {
      setFormError('Please select a valid PDF file (.pdf).');
      toast.error('Please select a PDF file');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (selected.size === 0) {
      setFormError('Selected PDF file is empty.');
      toast.error('Selected file is empty');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setFormError('File exceeds the 5MB maximum size limit.');
      toast.error('File must be 5MB or smaller');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setValidatingFile(true);
    const magicOk = await hasPdfMagicBytes(selected);
    if (checkId !== fileCheckCounterRef.current) return;
    setValidatingFile(false);

    if (!magicOk) {
      setFormError('This file does not appear to be a real PDF document (invalid PDF header).');
      toast.error('Invalid PDF file signature');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setFormError('');
    setFile(selected);
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return; // user cancelled file picker
    validateAndSetFile(selected);
  };

  const handleClearFile = () => {
    fileCheckCounterRef.current += 1;
    setValidatingFile(false);
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer?.files?.[0];
    validateAndSetFile(dropped);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragActive(false);
    }
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!file) {
      setFormError('Please upload your resume as a PDF file.');
      return;
    }
    const trimmedJd = jobDescription.trim();
    if (trimmedJd.length < MIN_JD_LEN) {
      setFormError(`Please enter a job description (at least ${MIN_JD_LEN} characters).`);
      return;
    }
    if (trimmedJd.length > MAX_JD_LEN) {
      setFormError(`Job description must be under ${MAX_JD_LEN.toLocaleString()} characters.`);
      return;
    }

    const reqId = ++requestCounterRef.current;
    setLoading(true);
    setShowUploadForm(false);
    setResult(null);
    setImprovedResume(null);
    setCoverLetters([]);
    setCheckedKeywords(new Set());
    setLoadError('');

    try {
      const formData = new FormData();
      formData.append('resume', file);
      formData.append('jobDescription', trimmedJd);

      const res = await api.post('/resume/analyze', formData, {
        headers: { 'Content-Type': undefined },
        timeout: AI_REQUEST_TIMEOUT,
      });

      if (reqId !== requestCounterRef.current) return;
      const data = res.data?.data;
      hydrateResult(data);
      refreshHistoryCount();
      const newId = getResourceId(data);
      if (newId) navigate(`/resume-analyzer/${newId}`, { replace: true });
      toast.success('Analysis complete!');
    } catch (err) {
      if (reqId !== requestCounterRef.current) return;
      const msg = getApiErrorMessage(err, 'Resume analysis failed. Please try again.');
      setFormError(msg);
      setShowUploadForm(true);
      toast.error(msg);
    } finally {
      if (reqId === requestCounterRef.current) setLoading(false);
    }
  };

  const handleImproveResume = async (regenerate = false) => {
    const analysisId = getResourceId(result);
    if (!analysisId) return;

    const reqId = ++requestCounterRef.current;
    setImprovingResume(true);
    if (regenerate) setImprovedResume(null);

    try {
      const res = await api.post(
        '/resume/improve',
        { analysisId, regenerate },
        { timeout: AI_REQUEST_TIMEOUT }
      );
      if (reqId !== requestCounterRef.current) return;
      setImprovedResume(res.data?.data || null);
      toast.success(
        res.data?.data?.cached ? 'Loaded saved improved resume.' : 'Improved resume content generated!'
      );
    } catch (err) {
      if (reqId !== requestCounterRef.current) return;
      toast.error(getApiErrorMessage(err, 'Failed to generate improved resume.'));
    } finally {
      if (reqId === requestCounterRef.current) setImprovingResume(false);
    }
  };

  const handleExport = async (format) => {
    const analysisId = getResourceId(result);
    if (!isValidObjectId(analysisId) || !ALLOWED_EXPORT_FORMATS.has(format)) return;
    setExporting(format);
    try {
      const res = await api.get(
        `/resume/${encodeURIComponent(analysisId)}/export?format=${encodeURIComponent(format)}`,
        {
          responseType: 'blob',
        }
      );
      const baseName = sanitizeFilename(result.fileName?.replace(/\.pdf$/i, ''), 'resume-report');
      triggerBlobDownload(res.data, `${baseName}-analysis.${format}`);
      toast.success(`Exported ${format.toUpperCase()} report.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to export ${format.toUpperCase()} report.`));
    } finally {
      setExporting('');
    }
  };

  const toggleKeywordCheck = (kw) => {
    setCheckedKeywords((prev) => {
      const next = new Set(prev);
      if (next.has(kw)) next.delete(kw);
      else next.add(kw);
      return next;
    });
  };

  const analysisId = getResourceId(result);
  const trimmedJd = jobDescription.trim();
  const trimmedJdLen = trimmedJd.length;
  const jdWords = trimmedJd ? trimmedJd.split(/\s+/).length : 0;
  const jdReadiness = getJdReadiness(trimmedJdLen);

  const isUploadView = !loading && !loadingSaved && (!result || showUploadForm);

  const factorBreakdown = result
    ? FACTOR_META.map((meta) => ({
        ...meta,
        value: result[meta.key],
      })).filter((item) => typeof item.value === 'number')
    : [];

  const originalBreakdownMap = result
    ? {
        keywordScore: result.keywordScore,
        formattingScore: result.formattingScore,
        sectionScore: result.sectionScore,
        actionVerbScore: result.actionVerbScore,
        lengthDensityScore: result.lengthDensityScore,
      }
    : {};

  const scoreTier = result ? getScoreTier(result.atsScore) : null;

  const sectionEntries = result?.sectionAnalysis ? Object.entries(result.sectionAnalysis) : [];
  const sectionsFoundCount = sectionEntries.filter(([, present]) => Boolean(present)).length;

  const missingKeywords = Array.isArray(result?.missingKeywords) ? result.missingKeywords : [];
  const checklistPct =
    missingKeywords.length > 0
      ? Math.round((checkedKeywords.size / missingKeywords.length) * 100)
      : 0;

  const studioTabs = [
    { value: 'analysis', label: 'Overview', icon: BarChart3 },
    { value: 'enhance', label: 'AI Enhancer', icon: Sparkles },
    { value: 'rescore', label: 'Re-Score Lab', icon: RefreshCw },
    {
      value: 'cover-letter',
      label: 'Cover Letter',
      icon: Mail,
      badge: coverLetters.length > 0 ? coverLetters.length : undefined,
    },
  ];

  return (
    <PageTransition className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Studio Header Bar */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-subtle">
        <div className="min-w-0 space-y-1.5">
          {/* File Breadcrumb */}
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs">
            <span className="font-mono uppercase tracking-wider text-ink-muted">
              Resume Studio
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-ink-muted" />
            <span
              className="font-medium text-ink truncate max-w-[260px] sm:max-w-sm"
              title={result?.fileName || 'New Scan'}
            >
              {isUploadView ? 'New Analysis' : result?.fileName || 'Analysis Report'}
            </span>
            {result && !isUploadView && (
              <AiModeBadge
                aiPowered={result.aiPowered}
                usedFallback={result.usedFallback}
                className="ml-1"
              />
            )}
          </nav>

          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight">
            {isUploadView ? 'AI Resume Analyzer' : result?.fileName || 'Resume Analysis'}
          </h1>
          {isUploadView && (
            <p className="text-sm text-ink-muted">
              5-factor ATS scoring, keyword gap checklists, AI bullet rewrites, instant re-scoring,
              and tailored cover letters.
            </p>
          )}
        </div>

        {/* Studio Toolbar */}
        <div className="flex flex-wrap items-center gap-2 no-print flex-shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-2"
          >
            <Clock className="w-4 h-4" />
            <span>Saved History</span>
            {typeof historyCount === 'number' && (
              <span className="px-1.5 py-0.5 rounded-md bg-surface-2 border border-subtle font-mono text-[10px] font-bold text-ink tabular-nums">
                {historyCount}
              </span>
            )}
          </button>

          {result && !isUploadView && (
            <>
              <button
                type="button"
                onClick={() => setShowUploadForm(true)}
                className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                New Scan
              </button>

              {analysisId && (
                <div className="inline-flex items-center rounded-xl border border-subtle bg-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleExport('md')}
                    disabled={Boolean(exporting)}
                    className="px-3 py-2 text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors inline-flex items-center gap-1 border-r border-subtle disabled:opacity-50"
                    title="Export Markdown report"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exporting === 'md' ? '...' : 'MD'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('json')}
                    disabled={Boolean(exporting)}
                    className="px-3 py-2 text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors inline-flex items-center gap-1 border-r border-subtle disabled:opacity-50"
                    title="Export JSON report"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exporting === 'json' ? '...' : 'JSON'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-2 text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors inline-flex items-center gap-1"
                    title="Print PDF report"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                </div>
              )}

              {analysisId && (
                <Link
                  to={`/interview?analysisId=${analysisId}`}
                  className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5 shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Practice Tailored Interview
                </Link>
              )}
            </>
          )}

          {result && isUploadView && (
            <button
              type="button"
              onClick={() => setShowUploadForm(false)}
              className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Report
            </button>
          )}
        </div>
      </header>

      <ErrorBanner
        message={loadError}
        onRetry={() => routeId && setReloadNonce((n) => n + 1)}
      />

      {/* Print-only report summary header */}
      {result && !isUploadView && (
        <div className="hidden print:block pb-4 mb-4 border-b border-slate-300">
          <p className="text-xs uppercase tracking-wider text-slate-500">
            AI CareerForge — Resume ATS Report
          </p>
          <h2 className="text-xl font-bold text-slate-900 mt-1">{result.fileName}</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Generated {result.createdAt ? formatDate(result.createdAt) : 'Today'} · ATS Score:{' '}
            {result.atsScore}%
          </p>
        </div>
      )}

      {/* VIEW 1: TWO-COLUMN UPLOAD COMMAND WORKSPACE */}
      {isUploadView && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Upload + JD Form */}
          <SpotlightCard className="lg:col-span-7 p-6 sm:p-7">
            <form onSubmit={handleAnalyze} noValidate className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold text-ink">
                  Start New Analysis
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-ink-muted">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  PDF Header Verified
                </span>
              </div>

              <ErrorBanner message={formError} />

              {/* Tactile Magnetic PDF Dropzone */}
              <div>
                <span className="block text-xs font-semibold text-ink-2 mb-2">
                  Resume Document <span className="text-ink-muted font-normal">(PDF · max 5MB)</span>
                </span>

                <motion.div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  animate={{
                    scale: dragActive ? 1.01 : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                  className={`relative rounded-2xl border-2 border-dashed transition-colors focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2 focus-within:ring-offset-canvas ${
                    dragActive
                      ? 'border-brand bg-indigo-500/[0.08] shadow-[0_0_0_4px_rgba(99,102,241,0.16)]'
                      : file
                      ? 'border-emerald-500/45 bg-emerald-500/[0.04]'
                      : 'border-strong/80 bg-surface-2/40 hover:border-brand/60 hover:bg-indigo-500/[0.03]'
                  }`}
                >
                  <label
                    htmlFor="resume-file-input"
                    className="flex flex-col items-center justify-center w-full py-10 px-5 cursor-pointer text-center"
                  >
                    {validatingFile ? (
                      <>
                        <Spinner size="lg" label="Validating PDF" className="mb-3" />
                        <p className="text-sm font-semibold text-ink">Verifying PDF signature...</p>
                      </>
                    ) : file ? (
                      <div className="w-full max-w-md space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                          <FileCheck2 className="w-6 h-6" />
                        </div>
                        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-surface border border-emerald-500/25 shadow-sm max-w-full">
                          <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                          <span className="text-sm font-semibold text-ink truncate">
                            {file.name}
                          </span>
                          <span className="text-[11px] font-mono text-ink-muted flex-shrink-0">
                            {formatFileSize(file.size)}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted">
                          Verified PDF · Click or drop another file to replace
                        </p>
                      </div>
                    ) : (
                      <>
                        <motion.div
                          animate={dragActive ? { y: -4 } : { y: 0 }}
                          className={`w-14 h-14 flex items-center justify-center rounded-2xl mb-3 border transition-colors ${
                            dragActive
                              ? 'bg-brand-600 text-white border-brand-500 shadow-lg shadow-indigo-500/25'
                              : 'bg-surface border-subtle text-brand'
                          }`}
                        >
                          <Upload className="w-6 h-6" />
                        </motion.div>
                        <p className="text-sm font-semibold text-ink">
                          {dragActive ? 'Release to attach PDF' : 'Drop your resume PDF here'}
                        </p>
                        <p className="text-xs text-ink-muted mt-1">
                          or <span className="text-brand font-medium underline underline-offset-2">browse files</span> · PDF only · Up to 5 MB
                        </p>
                      </>
                    )}

                    <input
                      ref={fileInputRef}
                      id="resume-file-input"
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>

                  {file && (
                    <button
                      type="button"
                      onClick={handleClearFile}
                      className="absolute top-3 right-3 p-1.5 rounded-xl bg-surface text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 border border-subtle shadow-sm transition-colors"
                      aria-label="Remove selected file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </motion.div>
              </div>

              {/* Job Description Editor + Readiness Meter */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="job-description-input"
                    className="text-xs font-semibold text-ink-2"
                  >
                    Target Job Description
                  </label>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                    <span className={jdReadiness.text}>{jdReadiness.label}</span>
                    <span className="text-ink-muted">
                      {trimmedJdLen.toLocaleString()} / {MAX_JD_LEN.toLocaleString()}
                    </span>
                    {jobDescription && (
                      <button
                        type="button"
                        onClick={() => setJobDescription('')}
                        className="font-sans text-xs text-ink-muted hover:text-ink transition-colors"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="job-description-input"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the full job description (responsibilities, required skills, qualifications)..."
                  rows={9}
                  maxLength={MAX_JD_LEN}
                  className="input-field resize-y text-sm leading-relaxed bg-surface-2/50"
                  disabled={loading}
                />

                {/* Quality Readiness Meter */}
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden border border-subtle">
                    <motion.div
                      initial={false}
                      animate={{ width: `${jdReadiness.pct}%` }}
                      transition={{ duration: 0.3 }}
                      className={`h-full rounded-full ${jdReadiness.bar}`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>
                      {trimmedJdLen > 0 && trimmedJdLen < MIN_JD_LEN
                        ? `Add ${MIN_JD_LEN - trimmedJdLen} more characters to run ATS scan.`
                        : 'More detail yields sharper keyword & bullet tailoring.'}
                    </span>
                    <span className="font-mono tabular-nums">{jdWords} words</span>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || validatingFile}
                className="btn-primary w-full flex items-center justify-center gap-2 text-sm sm:text-base py-3 font-semibold"
              >
                {loading ? (
                  <>
                    <Spinner size="sm" light label="Analyzing resume" />
                    Analyzing Resume...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Analyze Resume
                  </>
                )}
              </button>
            </form>
          </SpotlightCard>

          {/* Right: Studio Preview & Scoring Guide */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="surface-card p-6 space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-brand mb-2">
                  <Target className="w-3.5 h-3.5" />
                  Scoring Engine
                </span>
                <h3 className="text-lg font-display font-bold text-ink tracking-tight">
                  5-Factor ATS Telemetry
                </h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  Every scan evaluates your resume across five weighted pillars before generating
                  tailored AI improvements.
                </p>
              </div>

              <div className="space-y-3">
                {FACTOR_META.map((factor, idx) => (
                  <div key={factor.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">{factor.label}</span>
                      <span className="font-mono font-bold text-brand">{factor.weight}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: factor.weight }}
                        transition={{ delay: 0.08 * idx, duration: 0.55 }}
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-400"
                      />
                    </div>
                    <p className="text-[11px] text-ink-muted">{factor.hint}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Studio Modules Grid */}
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  icon: ListChecks,
                  title: 'Keyword Checklist',
                  desc: 'Track missing JD skills live',
                },
                {
                  icon: Sparkles,
                  title: 'AI Diff Enhancer',
                  desc: 'Side-by-side bullet upgrades',
                },
                {
                  icon: RefreshCw,
                  title: 'Re-Score Lab',
                  desc: 'Test edits before re-exporting',
                },
                {
                  icon: Mail,
                  title: 'Cover Letter Studio',
                  desc: 'Tone-matched drafts saved',
                },
              ].map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.title}
                    className="surface-card-hover p-4 space-y-1.5"
                  >
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-brand flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <p className="text-xs font-semibold text-ink">{mod.title}</p>
                    <p className="text-[11px] text-ink-muted leading-snug">{mod.desc}</p>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="surface-card-hover w-full p-4 flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-surface-2 border border-subtle text-ink-2 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink">Browse Saved Analyses</p>
                  <p className="text-[11px] text-ink-muted">
                    {typeof historyCount === 'number'
                      ? `${historyCount} previous scan${historyCount === 1 ? '' : 's'} ready to reopen`
                      : 'Reopen reports, drafts, and cover letters'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-ink-muted" />
            </button>
          </aside>
        </div>
      )}

      {/* VIEW 2: LOADING SKELETON */}
      {(loading || loadingSaved) && (
        <div className="space-y-6" aria-busy="true">
          <div className="surface-card p-8 flex flex-col items-center justify-center text-center gap-3">
            <Spinner size="xl" label="Processing resume" />
            <h2 className="text-lg font-display font-bold text-ink">
              {loadingSaved ? 'Loading saved analysis...' : 'Analyzing your resume...'}
            </h2>
            <p className="text-sm text-ink-muted max-w-md">
              Evaluating keyword density, section completeness, formatting integrity, and action
              verbs against the target role.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="surface-card p-6 space-y-3">
            <Skeleton className="h-5 w-48 rounded-md" />
            <Skeleton className="h-3 w-full rounded-md" />
            <Skeleton className="h-3 w-5/6 rounded-md" />
            <Skeleton className="h-3 w-2/3 rounded-md" />
          </div>
        </div>
      )}

      {/* VIEW 3: RESULTS STUDIO WORKSPACE */}
      {result && !loading && !loadingSaved && !showUploadForm && (
        <div className="space-y-6">
          {/* Hero Score Studio Card */}
          <SpotlightCard className="p-6 sm:p-8">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full blur-3xl opacity-80 ${
                scoreTier?.glow || 'bg-indigo-500/10'
              }`}
            />

            <div className="relative space-y-6">
              <div className="grid lg:grid-cols-12 gap-8 items-center">
                {/* Primary Score Ring */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center lg:border-r lg:border-subtle lg:pr-6">
                  <ScoreRing
                    score={result.atsScore}
                    size={152}
                    label="Overall ATS Score"
                    suffix="%"
                    subtitle={scoreTier?.label}
                  />
                  {scoreTier && (
                    <span
                      className={`mt-3 px-3 py-1 rounded-full text-xs font-semibold border ${scoreTier.badge}`}
                    >
                      {scoreTier.label}
                    </span>
                  )}
                </div>

                {/* 5 Animated Horizontal Breakdown Bars */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-display font-bold text-ink uppercase tracking-wider">
                      5-Factor Breakdown
                    </h2>
                    <span className="text-[11px] font-mono text-ink-muted">Weighted Score</span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                    {factorBreakdown.map((item, idx) => (
                      <div key={item.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink-2">
                            {item.label}{' '}
                            <span className="text-ink-muted font-mono text-[10px]">
                              ({item.weight})
                            </span>
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${getScoreTextClass(
                              item.value
                            )}`}
                          >
                            <AnimatedNumber value={item.value} duration={750} suffix="%" />
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-surface-2 overflow-hidden border border-subtle">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, Math.max(0, item.value))}%` }}
                            transition={{
                              delay: 0.06 * idx,
                              duration: 0.65,
                              ease: 'easeOut',
                            }}
                            className={`h-full rounded-full ${getScoreBarClass(item.value)}`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Font-mono Telemetry Stat Pills */}
              <div className="pt-5 border-t border-subtle flex flex-wrap items-center gap-2.5">
                {typeof result.wordCount === 'number' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 border border-subtle text-xs font-mono text-ink-2 tabular-nums">
                    <span className="text-ink font-bold">{result.wordCount}</span> words
                  </span>
                )}
                {typeof result.bulletCount === 'number' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 border border-subtle text-xs font-mono text-ink-2 tabular-nums">
                    <span className="text-ink font-bold">{result.bulletCount}</span> bullets
                  </span>
                )}
                {typeof result.hasMetrics === 'boolean' && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-mono font-medium ${
                      result.hasMetrics
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {result.hasMetrics ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    {result.hasMetrics ? 'Metrics Detected' : 'No Metrics Yet'}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 border border-subtle text-xs font-mono text-ink-2 tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {result.matchedKeywords?.length || 0}
                  </span>{' '}
                  matched
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 border border-subtle text-xs font-mono text-ink-2 tabular-nums">
                  <span className="text-rose-600 dark:text-rose-400 font-bold">
                    {missingKeywords.length}
                  </span>{' '}
                  missing
                </span>
                {result.createdAt && (
                  <span className="sm:ml-auto text-xs font-mono text-ink-muted">
                    Scanned {formatDate(result.createdAt)}
                  </span>
                )}
              </div>
            </div>
          </SpotlightCard>

          {/* Studio Mode Switcher */}
          {analysisId && (
            <div className="no-print overflow-x-auto pb-1">
              <SegmentedControl
                options={studioTabs}
                value={activeTab}
                onChange={setActiveTab}
                layoutId="resume-studio-tabs"
                size="md"
                ariaLabel="Resume studio views"
              />
            </div>
          )}

          {/* Tab Body with AnimatePresence */}
          <AnimatePresence mode="wait">
            {activeTab === 'analysis' && (
              <motion.div
                key="tab-analysis"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                {/* Section Audit Badges */}
                {sectionEntries.length > 0 && (
                  <div className="surface-card p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand" />
                        Section Audit
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-surface-2 border border-subtle text-ink-2 tabular-nums">
                        {sectionsFoundCount} / {sectionEntries.length} Present
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {sectionEntries.map(([key, present]) => (
                        <div
                          key={key}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                            present
                              ? 'bg-emerald-500/[0.08] border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/[0.08] border-rose-500/25 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {present ? (
                            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-500" />
                          ) : (
                            <XCircle className="w-4 h-4 flex-shrink-0 text-rose-500" />
                          )}
                          <span className="truncate">{formatSectionLabel(key)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Keywords Grid */}
                <div className="grid lg:grid-cols-2 gap-5">
                  {/* Matched Keywords */}
                  <div className="surface-card p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        Matched Keywords
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {result.matchedKeywords?.length || 0}
                      </span>
                    </div>
                    <ExpandableChipList
                      items={result.matchedKeywords}
                      initialCount={24}
                      chipClass="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                      emptyText="No direct keyword matches detected yet."
                    />
                  </div>

                  {/* Missing Keywords Interactive Checklist */}
                  <div className="surface-card p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-500" />
                        Missing Keywords Checklist
                      </h3>
                      <div className="flex items-center gap-2">
                        {checkedKeywords.size > 0 && (
                          <button
                            type="button"
                            onClick={() => setCheckedKeywords(new Set())}
                            className="text-[11px] text-ink-muted hover:text-ink transition-colors"
                          >
                            Reset
                          </button>
                        )}
                        <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 tabular-nums">
                          {checkedKeywords.size}/{missingKeywords.length}
                        </span>
                      </div>
                    </div>

                    {missingKeywords.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden border border-subtle">
                          <motion.div
                            initial={false}
                            animate={{ width: `${checklistPct}%` }}
                            transition={{ duration: 0.3 }}
                            className="h-full rounded-full bg-emerald-500"
                          />
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Click keywords as you incorporate them into your resume ({checklistPct}%
                          addressed).
                        </p>
                      </div>
                    )}

                    <ExpandableChipList
                      items={missingKeywords}
                      initialCount={20}
                      chipClass="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 hover:bg-rose-500/20"
                      interactiveSet={checkedKeywords}
                      onToggleItem={toggleKeywordCheck}
                      emptyText="Awesome — zero critical missing keywords detected!"
                    />
                  </div>
                </div>

                {/* Action Verbs */}
                <div className="surface-card p-5 space-y-4">
                  <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                    <Zap className="w-4 h-4 text-brand" />
                    Action Verbs Audit
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-5">
                    <div className="p-4 rounded-xl bg-surface-2/60 border border-subtle space-y-2.5">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 font-mono">
                        DETECTED ({result.actionVerbsUsed?.length || 0})
                      </p>
                      <ExpandableChipList
                        items={result.actionVerbsUsed}
                        initialCount={12}
                        chipClass="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                        emptyText="No strong action verbs detected yet."
                      />
                    </div>
                    <div className="p-4 rounded-xl bg-surface-2/60 border border-subtle space-y-2.5">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 font-mono">
                        SUGGESTED ({result.actionVerbsMissing?.length || 0})
                      </p>
                      <ExpandableChipList
                        items={result.actionVerbsMissing}
                        initialCount={10}
                        chipClass="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                        emptyText="Great variety of strong action verbs!"
                      />
                    </div>
                  </div>
                </div>

                {/* Prioritized Suggestion Cards */}
                {result.suggestions?.length > 0 && (
                  <div className="surface-card p-5 space-y-4 border-brand/20">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                        <Lightbulb className="w-4 h-4 text-brand" />
                        Prioritized Improvement Plan
                      </h3>
                      <span className="text-xs font-mono text-ink-muted">
                        {result.suggestions.length} action items
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      {result.suggestions.map((s, idx) => {
                        const priority =
                          idx < 2
                            ? {
                                label: 'High Impact',
                                cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
                              }
                            : idx < 4
                            ? {
                                label: 'Medium',
                                cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
                              }
                            : {
                                label: 'Polish',
                                cls: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
                              };
                        return (
                          <div
                            key={idx}
                            className="p-4 rounded-xl bg-surface-2/60 border border-subtle flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="w-6 h-6 rounded-lg bg-brand/15 text-brand font-mono text-xs font-bold flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${priority.cls}`}
                              >
                                {priority.label}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">{s}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Deep AI Analysis */}
                {result.aiAnalysis && (
                  <div className="surface-card p-5 space-y-5">
                    <h3 className="text-sm font-display font-bold text-ink flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-teal" />
                      Deep Analysis
                    </h3>

                    {result.aiAnalysis.overallAssessment && (
                      <p className="text-sm text-ink-2 p-4 rounded-xl bg-surface-2/70 border border-subtle leading-relaxed">
                        {result.aiAnalysis.overallAssessment}
                      </p>
                    )}

                    <div className="grid sm:grid-cols-2 gap-4">
                      {result.aiAnalysis.strongPoints?.length > 0 && (
                        <div className="p-4 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 space-y-2">
                          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            Strong Points
                          </p>
                          <ul className="space-y-1.5 text-xs text-ink-2 list-disc list-inside leading-relaxed">
                            {result.aiAnalysis.strongPoints.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {result.aiAnalysis.weakPoints?.length > 0 && (
                        <div className="p-4 rounded-xl bg-rose-500/[0.06] border border-rose-500/20 space-y-2">
                          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                            Areas to Improve
                          </p>
                          <ul className="space-y-1.5 text-xs text-ink-2 list-disc list-inside leading-relaxed">
                            {result.aiAnalysis.weakPoints.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {result.aiAnalysis.phrasingImprovements?.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand">
                          Phrasing Improvements
                        </p>
                        <div className="space-y-2">
                          {result.aiAnalysis.phrasingImprovements.map((item, i) => (
                            <div
                              key={i}
                              className="p-3.5 rounded-xl bg-surface-2/60 border border-subtle space-y-1.5"
                            >
                              <p className="text-xs text-rose-700 dark:text-rose-300 line-through">
                                {item.original}
                              </p>
                              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                                {item.improved}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.aiAnalysis.industryInsights && (
                      <div className="p-4 rounded-xl bg-sky-500/[0.08] border border-sky-500/25">
                        <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-1">
                          Industry Insight
                        </p>
                        <p className="text-sm text-ink-2 leading-relaxed">
                          {result.aiAnalysis.industryInsights}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'enhance' && (
              <motion.div
                key="tab-enhance"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <ResumeEnhancerPanel
                  improvedResume={improvedResume}
                  improving={improvingResume}
                  onGenerate={handleImproveResume}
                />
              </motion.div>
            )}

            {activeTab === 'rescore' && analysisId && (
              <motion.div
                key="tab-rescore"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <ResumeRescorePanel
                  analysisId={analysisId}
                  initialText={result.resumeText || ''}
                  originalScore={result.atsScore}
                  originalBreakdown={originalBreakdownMap}
                />
              </motion.div>
            )}

            {activeTab === 'cover-letter' && analysisId && (
              <motion.div
                key="tab-cover-letter"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <CoverLetterPanel
                  analysisId={analysisId}
                  savedLetters={coverLetters}
                  onLetterCreated={(letter) =>
                    setCoverLetters((prev) => [letter, ...prev].slice(0, 10))
                  }
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <ResumeHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        activeId={analysisId}
        onSelect={(id) => navigate(`/resume-analyzer/${id}`)}
        onCountChange={setHistoryCount}
        onDeleted={(deletedId) => {
          setHistoryCount((prev) => (typeof prev === 'number' ? Math.max(0, prev - 1) : prev));
          if (deletedId === analysisId) {
            setResult(null);
            setImprovedResume(null);
            setCoverLetters([]);
            setShowUploadForm(false);
            navigate('/resume-analyzer', { replace: true });
          }
        }}
      />
    </PageTransition>
  );
}
