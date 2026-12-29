import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../services/api';
import {
  formatSectionLabel,
  formatDate,
  getScoreBarClass,
  getScoreTextClass,
  getResourceId,
} from '../constants/options';
import { triggerBlobDownload, sanitizeFilename } from '../utils/download';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import AiModeBadge from '../components/AiModeBadge';
import ResumeHistoryDrawer from '../components/resume/ResumeHistoryDrawer';
import ResumeEnhancerPanel from '../components/resume/ResumeEnhancerPanel';
import ResumeRescorePanel from '../components/resume/ResumeRescorePanel';
import CoverLetterPanel from '../components/resume/CoverLetterPanel';
import {
  HiOutlineUpload,
  HiOutlineDocumentText,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlineExclamation,
  HiOutlineLightBulb,
  HiOutlineSparkles,
  HiOutlineDownload,
  HiOutlinePrinter,
  HiOutlineClock,
  HiOutlineX,
  HiOutlineChatAlt2,
  HiOutlineMail,
  HiOutlineRefresh,
} from 'react-icons/hi';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MIN_JD_LEN = 20;
const MAX_JD_LEN = 15000;

function ExpandableChipList({ items = [], initialCount = 20, chipClass, emptyText, interactiveSet, onToggleItem }) {
  const [expanded, setExpanded] = useState(false);
  const safeItems = Array.isArray(items) ? items : [];

  if (safeItems.length === 0) {
    return emptyText ? <p className="text-xs text-slate-400">{emptyText}</p> : null;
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
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border transition-all ${
                isChecked
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 line-through opacity-80'
                  : chipClass
              }`}
              title={isChecked ? 'Click to unmark as added' : 'Click to mark as added to your resume'}
            >
              {isChecked && <HiOutlineCheckCircle className="w-3.5 h-3.5" />}
              {item}
            </button>
          );
        }
        return (
          <span key={item} className={`px-2.5 py-1 text-xs font-medium rounded-full ${chipClass}`}>
            {item}
          </span>
        );
      })}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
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
  const [formError, setFormError] = useState('');

  const [result, setResult] = useState(null);
  const [improvedResume, setImprovedResume] = useState(null);
  const [improvingResume, setImprovingResume] = useState(false);
  const [coverLetters, setCoverLetters] = useState([]);
  const [checkedKeywords, setCheckedKeywords] = useState(() => new Set());
  const [activeTab, setActiveTab] = useState('analysis'); // analysis | enhance | rescore | cover-letter
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exporting, setExporting] = useState('');

  const fileInputRef = useRef(null);
  const requestCounterRef = useRef(0);

  const hydrateResult = useCallback((data) => {
    setResult(data);
    setImprovedResume(data?.improvedVersion || null);
    setCoverLetters(Array.isArray(data?.coverLetters) ? data.coverLetters : []);
    setCheckedKeywords(new Set());
    if (data?.jobDescription) {
      setJobDescription(data.jobDescription);
    }
    setActiveTab('analysis');
    setLoadError('');
  }, []);

  // Load saved analysis when route param :id changes
  useEffect(() => {
    if (!routeId) return undefined;
    const currentId = getResourceId(result);
    if (currentId && currentId === routeId) return undefined;

    const controller = new AbortController();
    let active = true;
    setLoadingSaved(true);
    setLoadError('');

    api
      .get(`/resume/${routeId}`, { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        hydrateResult(res.data?.data || null);
      })
      .catch((err) => {
        if (!active || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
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
  }, [routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateAndSetFile = (selected) => {
    if (!selected) return;
    const isPdf =
      selected.type === 'application/pdf' ||
      selected.name?.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setFormError('Please select a valid PDF file (.pdf).');
      toast.error('Please select a PDF file');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setFormError('File exceeds the 5MB maximum size limit.');
      toast.error('File must be 5MB or smaller');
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
    setDragActive(false);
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
      const newId = getResourceId(data);
      if (newId) navigate(`/resume-analyzer/${newId}`, { replace: true });
      toast.success('Analysis complete!');
    } catch (err) {
      if (reqId !== requestCounterRef.current) return;
      const msg = getApiErrorMessage(err, 'Resume analysis failed. Please try again.');
      setFormError(msg);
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
    if (!analysisId) return;
    setExporting(format);
    try {
      const res = await api.get(`/resume/${analysisId}/export?format=${format}`, {
        responseType: 'blob',
      });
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
  const trimmedJdLen = jobDescription.trim().length;

  const factorBreakdown = result
    ? [
        { label: 'Keyword Match', value: result.keywordScore },
        { label: 'Formatting', value: result.formattingScore },
        { label: 'Sections', value: result.sectionScore },
        { label: 'Action Verbs', value: result.actionVerbScore },
        { label: 'Length & Density', value: result.lengthDensityScore },
      ].filter((item) => typeof item.value === 'number')
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">AI Resume Analyzer</h1>
          <p className="text-slate-500 mt-1">
            Upload a PDF resume, check 5-factor ATS scores, re-score edits, and draft cover letters
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="btn-secondary inline-flex items-center justify-center gap-2 text-sm py-2 px-4 self-start sm:self-auto no-print"
        >
          <HiOutlineClock className="w-4 h-4" />
          Saved History
        </button>
      </div>

      <ErrorBanner message={loadError} onRetry={() => routeId && navigate(0)} className="mb-6" />

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Upload Form */}
        <div className="lg:col-span-5 card no-print lg:sticky lg:top-24">
          <form onSubmit={handleAnalyze} noValidate className="space-y-5">
            <h2 className="text-lg font-bold text-slate-900">
              {result ? 'Analyze Another Resume' : 'New Analysis'}
            </h2>

            <ErrorBanner message={formError} />

            {/* Drag-and-Drop PDF Upload */}
            <div>
              <span className="block text-sm font-semibold text-slate-700 mb-2">Resume (PDF, max 5MB)</span>
              <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                className={`relative rounded-xl border-2 border-dashed transition-all focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 ${
                  dragActive
                    ? 'border-primary-500 bg-primary-50'
                    : file
                    ? 'border-emerald-300 bg-emerald-50/40'
                    : 'border-slate-300 hover:border-primary-400 hover:bg-slate-50'
                }`}
              >
                <label
                  htmlFor="resume-file-input"
                  className="flex flex-col items-center justify-center w-full py-8 px-4 cursor-pointer text-center"
                >
                  {file ? (
                    <>
                      <HiOutlineDocumentText className="w-10 h-10 text-emerald-600 mb-2" />
                      <p className="text-sm font-semibold text-slate-800 max-w-full truncate px-2">
                        {file.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {(file.size / 1024).toFixed(1)} KB · Click or drop to replace
                      </p>
                    </>
                  ) : (
                    <>
                      <HiOutlineUpload className="w-10 h-10 text-slate-400 mb-2" />
                      <p className="text-sm font-medium text-slate-700">
                        {dragActive ? 'Drop PDF here' : 'Click to upload or drag & drop'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">PDF only · Up to 5MB</p>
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
                    className="absolute top-2.5 right-2.5 p-1 rounded-full bg-white text-slate-500 hover:text-red-600 border border-slate-200 shadow-sm"
                    aria-label="Remove selected file"
                  >
                    <HiOutlineX className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Job Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="job-description-input" className="text-sm font-semibold text-slate-700">
                  Target Job Description
                </label>
                <span
                  className={`text-xs font-medium ${
                    trimmedJdLen >= MIN_JD_LEN ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {trimmedJdLen.toLocaleString()} / {MAX_JD_LEN.toLocaleString()}
                </span>
              </div>
              <textarea
                id="job-description-input"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job description here (skills, responsibilities, qualifications)..."
                rows={8}
                maxLength={MAX_JD_LEN}
                className="input-field resize-y text-sm"
                disabled={loading}
              />
              {trimmedJdLen > 0 && trimmedJdLen < MIN_JD_LEN && (
                <p className="text-xs text-amber-700 mt-1">
                  Add {MIN_JD_LEN - trimmedJdLen} more characters to enable analysis.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2 text-base py-3"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Analyzing resume" />
                  Analyzing Resume...
                </>
              ) : (
                <>
                  <HiOutlineLightBulb className="w-5 h-5" />
                  Analyze Resume
                </>
              )}
            </button>
          </form>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-7">
          {!result && !loading && !loadingSaved && (
            <div className="card flex flex-col items-center justify-center min-h-[420px] text-center">
              <HiOutlineDocumentText className="w-16 h-16 text-slate-300 mb-4" />
              <h3 className="text-lg font-semibold text-slate-700">Ready to Analyze</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm">
                Upload a PDF resume and job description to get ATS scores, keyword gaps, re-scoring, and cover letters.
              </p>
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="btn-secondary mt-5 text-sm py-2 px-4 inline-flex items-center gap-1.5"
              >
                <HiOutlineClock className="w-4 h-4" />
                Browse Saved Analyses
              </button>
            </div>
          )}

          {(loading || loadingSaved) && (
            <div className="card flex flex-col items-center justify-center min-h-[420px] gap-3">
              <Spinner size="xl" label="Processing resume" />
              <h3 className="text-lg font-semibold text-slate-700">
                {loadingSaved ? 'Loading saved analysis...' : 'Analyzing your resume...'}
              </h3>
              <p className="text-sm text-slate-500">
                Reviewing keywords, structure, formatting, and action verbs
              </p>
            </div>
          )}

          {result && !loading && !loadingSaved && (
            <div className="space-y-5 animate-slide-up">
              {/* Result Header & Actions */}
              <div className="card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h2 className="text-lg font-bold text-slate-900 truncate" title={result.fileName}>
                        {result.fileName || 'Analyzed Resume'}
                      </h2>
                      <AiModeBadge aiPowered={result.aiPowered} usedFallback={result.usedFallback} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {result.createdAt ? `Analyzed ${formatDate(result.createdAt)}` : 'Latest scan'}
                      {typeof result.wordCount === 'number' ? ` · ${result.wordCount} words` : ''}
                      {typeof result.bulletCount === 'number' ? ` · ${result.bulletCount} bullets` : ''}
                      {typeof result.hasMetrics === 'boolean'
                        ? result.hasMetrics
                          ? ' · Metrics detected'
                          : ' · No metrics detected'
                        : ''}
                    </p>
                  </div>

                  {/* Export / Print / Interview actions */}
                  <div className="flex flex-wrap gap-2 no-print flex-shrink-0">
                    {analysisId && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleExport('md')}
                          disabled={Boolean(exporting)}
                          className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1"
                        >
                          <HiOutlineDownload className="w-3.5 h-3.5" />
                          {exporting === 'md' ? '...' : 'MD'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExport('json')}
                          disabled={Boolean(exporting)}
                          className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1"
                        >
                          <HiOutlineDownload className="w-3.5 h-3.5" />
                          {exporting === 'json' ? '...' : 'JSON'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1"
                    >
                      <HiOutlinePrinter className="w-3.5 h-3.5" />
                      Print
                    </button>
                  </div>
                </div>

                {/* Score Rings */}
                <div className="flex flex-wrap justify-center sm:justify-around gap-6 py-4 bg-slate-50 rounded-xl border border-slate-100">
                  <ScoreRing score={result.atsScore} label="ATS Score" size={124} suffix="%" />
                  <ScoreRing score={result.keywordScore} label="Keywords" size={96} suffix="%" />
                  <ScoreRing score={result.formattingScore} label="Formatting" size={96} suffix="%" />
                </div>

                {analysisId && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 no-print">
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Analysis views">
                      {[
                        { id: 'analysis', label: 'Analysis', icon: HiOutlineDocumentText },
                        { id: 'enhance', label: 'AI Enhancer', icon: HiOutlineSparkles },
                        { id: 'rescore', label: 'Re-Score', icon: HiOutlineRefresh },
                        { id: 'cover-letter', label: `Cover Letter${coverLetters.length ? ` (${coverLetters.length})` : ''}`, icon: HiOutlineMail },
                      ].map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveTab(tab.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-primary-600 text-white shadow-sm'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    <Link
                      to={`/interview?analysisId=${analysisId}`}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 hover:underline"
                    >
                      <HiOutlineChatAlt2 className="w-4 h-4" />
                      Practice Tailored Interview
                    </Link>
                  </div>
                )}
              </div>

              {/* Tab: Analysis */}
              {activeTab === 'analysis' && (
                <div className="space-y-5">
                  {/* 5-Factor Breakdown */}
                  {factorBreakdown.length > 0 && (
                    <div className="card">
                      <h3 className="text-base font-bold text-slate-900 mb-4">5-Factor Score Breakdown</h3>
                      <div className="grid sm:grid-cols-2 gap-4">
                        {factorBreakdown.map((item) => (
                          <div key={item.label}>
                            <div className="flex justify-between text-xs font-semibold mb-1.5">
                              <span className="text-slate-700">{item.label}</span>
                              <span className={`tabular-nums ${getScoreTextClass(item.value)}`}>
                                {item.value}%
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${getScoreBarClass(item.value)}`}
                                style={{ width: `${Math.min(100, Math.max(0, item.value))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Section Analysis */}
                  {result.sectionAnalysis && (
                    <div className="card">
                      <h3 className="text-base font-bold text-slate-900 mb-4">Resume Sections</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {Object.entries(result.sectionAnalysis).map(([key, present]) => (
                          <div
                            key={key}
                            className={`flex items-center gap-2 p-2.5 rounded-lg border ${
                              present
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-red-50 border-red-200 text-red-800'
                            }`}
                          >
                            {present ? (
                              <HiOutlineCheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                            ) : (
                              <HiOutlineXCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
                            )}
                            <span className="text-xs font-semibold">{formatSectionLabel(key)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matched Keywords */}
                  {result.matchedKeywords?.length > 0 && (
                    <div className="card">
                      <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-1.5">
                        <HiOutlineCheckCircle className="w-5 h-5 text-emerald-600" />
                        Matched Keywords ({result.matchedKeywords.length})
                      </h3>
                      <ExpandableChipList
                        items={result.matchedKeywords}
                        initialCount={24}
                        chipClass="bg-emerald-100 text-emerald-800"
                      />
                    </div>
                  )}

                  {/* Missing Keywords Checklist */}
                  {result.missingKeywords?.length > 0 && (
                    <div className="card">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                          <HiOutlineExclamation className="w-5 h-5 text-red-600" />
                          Missing Keywords ({result.missingKeywords.length})
                        </h3>
                        {checkedKeywords.size > 0 && (
                          <span className="text-xs font-semibold text-emerald-700">
                            {checkedKeywords.size} checked off
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mb-3">
                        Click keywords to check them off as you add them to your resume.
                      </p>
                      <ExpandableChipList
                        items={result.missingKeywords}
                        initialCount={20}
                        chipClass="bg-red-50 text-red-800 border-red-200 hover:bg-red-100"
                        interactiveSet={checkedKeywords}
                        onToggleItem={toggleKeywordCheck}
                      />
                    </div>
                  )}

                  {/* Action Verbs */}
                  <div className="card">
                    <h3 className="text-base font-bold text-slate-900 mb-3">Action Verbs</h3>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-semibold text-emerald-700 mb-2">
                          Used ({result.actionVerbsUsed?.length || 0})
                        </p>
                        <ExpandableChipList
                          items={result.actionVerbsUsed}
                          initialCount={10}
                          chipClass="bg-emerald-50 text-emerald-800"
                          emptyText="No strong action verbs detected yet."
                        />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-orange-700 mb-2">
                          Suggested ({result.actionVerbsMissing?.length || 0})
                        </p>
                        <ExpandableChipList
                          items={result.actionVerbsMissing}
                          initialCount={8}
                          chipClass="bg-orange-50 text-orange-800"
                          emptyText="Great variety of action verbs!"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Suggestions */}
                  {result.suggestions?.length > 0 && (
                    <div className="card border-primary-200 bg-primary-50/40">
                      <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-1.5">
                        <HiOutlineLightBulb className="w-5 h-5 text-primary-600" />
                        Improvement Suggestions
                      </h3>
                      <ul className="space-y-2.5">
                        {result.suggestions.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="w-5 h-5 bg-primary-600 text-white rounded-full flex items-center justify-center flex-shrink-0 text-[11px] font-bold mt-0.5">
                              {idx + 1}
                            </span>
                            <span className="text-sm text-slate-700">{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* AI Deep Analysis */}
                  {result.aiAnalysis && (
                    <div className="card space-y-4">
                      <h3 className="text-base font-bold text-slate-900">Deep Analysis</h3>
                      {result.aiAnalysis.overallAssessment && (
                        <p className="text-sm text-slate-700 p-3.5 bg-slate-50 rounded-lg leading-relaxed">
                          {result.aiAnalysis.overallAssessment}
                        </p>
                      )}
                      <div className="grid sm:grid-cols-2 gap-4">
                        {result.aiAnalysis.strongPoints?.length > 0 && (
                          <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-100">
                            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 mb-1.5">
                              Strong Points
                            </p>
                            <ul className="list-disc list-inside text-xs text-slate-700 space-y-1">
                              {result.aiAnalysis.strongPoints.map((p, i) => (
                                <li key={i}>{p}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {result.aiAnalysis.weakPoints?.length > 0 && (
                          <div className="p-3 bg-red-50/60 rounded-lg border border-red-100">
                            <p className="text-xs font-bold uppercase tracking-wide text-red-800 mb-1.5">
                              Areas to Improve
                            </p>
                            <ul className="list-disc list-inside text-xs text-slate-700 space-y-1">
                              {result.aiAnalysis.weakPoints.map((p, i) => (
                                <li key={i}>{p}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                      {result.aiAnalysis.phrasingImprovements?.length > 0 && (
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-primary-700 mb-2">
                            Phrasing Improvements
                          </p>
                          <div className="space-y-2">
                            {result.aiAnalysis.phrasingImprovements.map((item, i) => (
                              <div key={i} className="p-3 bg-slate-50 rounded-lg border border-slate-200/70 space-y-1">
                                <p className="text-xs text-red-700 line-through">{item.original}</p>
                                <p className="text-xs text-emerald-800 font-medium">{item.improved}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {result.aiAnalysis.industryInsights && (
                        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg">
                          <p className="text-xs font-bold uppercase tracking-wide text-blue-800 mb-1">
                            Industry Insight
                          </p>
                          <p className="text-sm text-blue-900">{result.aiAnalysis.industryInsights}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Tab: AI Enhancer */}
              {activeTab === 'enhance' && (
                <ResumeEnhancerPanel
                  improvedResume={improvedResume}
                  improving={improvingResume}
                  onGenerate={handleImproveResume}
                />
              )}

              {/* Tab: Re-Score */}
              {activeTab === 'rescore' && analysisId && (
                <ResumeRescorePanel
                  analysisId={analysisId}
                  initialText={result.resumeText || ''}
                  originalScore={result.atsScore}
                />
              )}

              {/* Tab: Cover Letter */}
              {activeTab === 'cover-letter' && analysisId && (
                <CoverLetterPanel
                  analysisId={analysisId}
                  savedLetters={coverLetters}
                  onLetterCreated={(letter) => setCoverLetters((prev) => [letter, ...prev].slice(0, 10))}
                />
              )}
            </div>
          )}
        </div>
      </div>

      <ResumeHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        activeId={analysisId}
        onSelect={(id) => navigate(`/resume-analyzer/${id}`)}
        onDeleted={(deletedId) => {
          if (deletedId === analysisId) {
            setResult(null);
            setImprovedResume(null);
            setCoverLetters([]);
            navigate('/resume-analyzer', { replace: true });
          }
        }}
      />
    </div>
  );
}
