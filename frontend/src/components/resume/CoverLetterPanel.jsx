import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Copy,
  Check,
  Download,
  Sparkles,
  FileText,
  Building2,
  UserCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../../services/api';
import { COVER_LETTER_TONES, formatDate, isValidObjectId } from '../../constants/options';
import { copyTextToClipboard } from '../../utils/clipboard';
import { downloadTextFile, sanitizeFilename } from '../../utils/download';
import AiModeBadge from '../AiModeBadge';
import SegmentedControl from '../SegmentedControl';
import Spinner from '../Spinner';
import ErrorBanner from '../ErrorBanner';

export default function CoverLetterPanel({ analysisId, savedLetters = [], onLetterCreated }) {
  const [companyName, setCompanyName] = useState('');
  const [hiringManager, setHiringManager] = useState('');
  const [tone, setTone] = useState('professional');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeLetter, setActiveLetter] = useState(savedLetters[0] || null);
  const activeAnalysisIdRef = useRef(analysisId);
  const abortRef = useRef(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    activeAnalysisIdRef.current = analysisId;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setGenerating(false);
    setError('');
  }, [analysisId]);

  useEffect(() => {
    setActiveLetter(savedLetters[0] || null);
  }, [analysisId, savedLetters]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    const company = companyName.trim();
    if (!company) {
      setError('Please enter the company name.');
      return;
    }
    if (!isValidObjectId(analysisId)) {
      setError('Invalid resume analysis reference.');
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++requestSeqRef.current;
    const targetAnalysisId = analysisId;

    setGenerating(true);
    try {
      const payload = {
        companyName: company,
        tone,
      };
      if (hiringManager.trim()) payload.hiringManager = hiringManager.trim();

      const res = await api.post(
        `/resume/${encodeURIComponent(targetAnalysisId)}/cover-letter`,
        payload,
        {
          timeout: AI_REQUEST_TIMEOUT,
          signal: controller.signal,
        }
      );
      if (reqId !== requestSeqRef.current || activeAnalysisIdRef.current !== targetAnalysisId) {
        return;
      }
      const letter = res.data?.data;
      if (letter) {
        setActiveLetter(letter);
        if (onLetterCreated) onLetterCreated(letter);
      }
      toast.success('Cover letter generated!');
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      if (reqId !== requestSeqRef.current || activeAnalysisIdRef.current !== targetAnalysisId) {
        return;
      }
      const msg = getApiErrorMessage(err, 'Failed to generate cover letter.');
      setError(msg);
      toast.error(msg);
    } finally {
      if (reqId === requestSeqRef.current) {
        abortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const formatLetterForExport = (letter) => {
    const parts = [];
    if (letter.subjectLine) parts.push(`Subject: ${letter.subjectLine}\n`);
    parts.push(letter.content || '');
    return parts.join('\n');
  };

  const handleCopy = async (letter) => {
    const ok = await copyTextToClipboard(formatLetterForExport(letter));
    if (ok) {
      toast.success('Cover letter copied!');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('Copy failed. Please copy manually.');
    }
  };

  const handleDownload = (letter) => {
    const fname = `cover-letter-${sanitizeFilename(letter.companyName, 'company')}.txt`;
    downloadTextFile(formatLetterForExport(letter), fname);
    toast.success('Downloaded cover letter.');
  };

  const activeWordCount = activeLetter?.content?.trim()
    ? activeLetter.content.trim().split(/\s+/).length
    : 0;

  return (
    <div className="grid xl:grid-cols-12 gap-5 items-start">
      {/* Left Studio Controls */}
      <div className="xl:col-span-5 space-y-4">
        <div className="surface-card p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-brand flex items-center justify-center flex-shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-display font-bold text-ink tracking-tight">
                Cover Letter Studio
              </h3>
              <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                Crafted from your analyzed resume and target JD. Up to 10 drafts persist per scan.
              </p>
            </div>
          </div>

          <ErrorBanner message={error} />

          <form onSubmit={handleGenerate} noValidate className="space-y-4">
            <div>
              <label htmlFor="cl-company" className="block text-xs font-semibold text-ink-2 mb-1.5">
                Company Name
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="cl-company"
                  type="text"
                  maxLength={120}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Acme Corp"
                  className="input-field pl-10"
                  disabled={generating}
                />
              </div>
            </div>

            <div>
              <label htmlFor="cl-manager" className="block text-xs font-semibold text-ink-2 mb-1.5">
                Hiring Manager{' '}
                <span className="text-ink-muted font-normal">(optional)</span>
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="cl-manager"
                  type="text"
                  maxLength={120}
                  value={hiringManager}
                  onChange={(e) => setHiringManager(e.target.value)}
                  placeholder="e.g., Sarah Chen"
                  className="input-field pl-10"
                  disabled={generating}
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-ink-2 mb-2">Voice & Tone</span>
              <SegmentedControl
                options={COVER_LETTER_TONES.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                }))}
                value={tone}
                onChange={setTone}
                layoutId="cover-letter-tone"
                size="sm"
                ariaLabel="Cover letter tone"
              />
            </div>

            <button
              type="submit"
              disabled={generating || !companyName.trim()}
              className="btn-primary w-full inline-flex items-center justify-center gap-2 text-sm py-2.5"
            >
              {generating ? (
                <>
                  <Spinner size="sm" light label="Generating cover letter" />
                  Drafting Letter...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Cover Letter
                </>
              )}
            </button>
          </form>
        </div>

        {/* Saved Drafts History Pills */}
        {savedLetters.length > 0 && (
          <div className="surface-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-2 uppercase tracking-wider">
                Saved Drafts
              </span>
              <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                {savedLetters.length} / 10
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {savedLetters.map((letter, idx) => {
                const key = letter._id || `${letter.companyName}-${idx}`;
                const isActive =
                  activeLetter &&
                  activeLetter._id === letter._id &&
                  activeLetter.createdAt === letter.createdAt;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveLetter(letter)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                      isActive
                        ? 'bg-brand-600 text-white border-brand-500 shadow-sm'
                        : 'bg-surface-2 text-ink-2 border-subtle hover:border-strong hover:text-ink'
                    }`}
                  >
                    <span className="truncate max-w-[140px]">{letter.companyName}</span>
                    <span
                      className={`text-[10px] capitalize opacity-80 ${
                        isActive ? 'text-white/85' : 'text-ink-muted'
                      }`}
                    >
                      · {letter.tone}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Stationery Document Preview */}
      <div className="xl:col-span-7">
        <AnimatePresence mode="wait">
          {activeLetter ? (
            <motion.article
              key={activeLetter._id || `${activeLetter.companyName}-${activeLetter.createdAt}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="rounded-2xl overflow-hidden border border-strong bg-white dark:bg-[#0F1526] shadow-xl shadow-slate-950/5 dark:shadow-black/40"
            >
              {/* Top Accent Rule */}
              <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-teal-400" />

              {/* Document Header Bar */}
              <div className="px-6 py-4 border-b border-subtle bg-slate-50/80 dark:bg-surface-2/60 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-display font-bold text-ink truncate">
                      {activeLetter.companyName}
                    </h4>
                    <AiModeBadge
                      aiPowered={activeLetter.aiPowered}
                      usedFallback={activeLetter.usedFallback}
                    />
                  </div>
                  <p className="text-xs text-ink-muted mt-1">
                    Tone: <span className="capitalize text-ink-2 font-medium">{activeLetter.tone}</span>
                    {activeLetter.hiringManager ? ` · To: ${activeLetter.hiringManager}` : ''}
                    {activeLetter.createdAt ? ` · ${formatDate(activeLetter.createdAt)}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeLetter)}
                    className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(activeLetter)}
                    className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .TXT
                  </button>
                </div>
              </div>

              {/* Paper Stationery Body */}
              <div className="px-6 sm:px-9 py-7 sm:py-9 space-y-6">
                {activeLetter.subjectLine && (
                  <div className="pb-4 border-b border-subtle">
                    <span className="block text-[10px] font-mono font-bold uppercase tracking-widest text-ink-muted mb-1">
                      Subject Line
                    </span>
                    <p className="text-sm font-semibold text-ink">{activeLetter.subjectLine}</p>
                  </div>
                )}

                <div className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 whitespace-pre-line leading-[1.8] max-w-[68ch]">
                  {activeLetter.content}
                </div>

                <div className="pt-5 border-t border-subtle flex items-center justify-between text-[11px] font-mono text-ink-muted">
                  <span>AI CareerForge Stationery Draft</span>
                  <span className="tabular-nums">{activeWordCount} words</span>
                </div>
              </div>
            </motion.article>
          ) : (
            <motion.div
              key="empty-stationery"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="surface-card border-dashed border-strong/70 min-h-[420px] p-8 sm:p-12 flex flex-col items-center justify-center text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-subtle text-ink-muted flex items-center justify-center mb-4">
                <FileText className="w-7 h-7" />
              </div>
              <h4 className="text-base font-display font-bold text-ink mb-1.5">
                Stationery Preview Ready
              </h4>
              <p className="text-sm text-ink-muted max-w-sm leading-relaxed">
                Enter the target company name, select a tone, and generate a crisp, formatted cover
                letter tailored to this resume analysis.
              </p>

              {/* Subtle Paper Wireframe Lines */}
              <div aria-hidden="true" className="w-full max-w-xs mt-8 space-y-2.5 opacity-40">
                <div className="h-2.5 rounded-full bg-surface-2 border border-subtle w-2/5" />
                <div className="h-2 rounded-full bg-surface-2 w-full" />
                <div className="h-2 rounded-full bg-surface-2 w-11/12" />
                <div className="h-2 rounded-full bg-surface-2 w-4/5" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
