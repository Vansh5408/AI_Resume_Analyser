import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../../services/api';
import { COVER_LETTER_TONES, formatDate } from '../../constants/options';
import { copyTextToClipboard } from '../../utils/clipboard';
import { downloadTextFile, sanitizeFilename } from '../../utils/download';
import AiModeBadge from '../AiModeBadge';
import Spinner from '../Spinner';
import ErrorBanner from '../ErrorBanner';
import {
  HiOutlineMail,
  HiOutlineClipboardCopy,
  HiOutlineDownload,
  HiOutlineSparkles,
} from 'react-icons/hi';

export default function CoverLetterPanel({ analysisId, savedLetters = [], onLetterCreated }) {
  const [companyName, setCompanyName] = useState('');
  const [hiringManager, setHiringManager] = useState('');
  const [tone, setTone] = useState('professional');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [activeLetter, setActiveLetter] = useState(savedLetters[0] || null);

  useEffect(() => {
    setActiveLetter(savedLetters[0] || null);
  }, [analysisId, savedLetters]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    const company = companyName.trim();
    if (!company) {
      setError('Please enter the company name.');
      return;
    }

    setGenerating(true);
    try {
      const payload = {
        companyName: company,
        tone,
      };
      if (hiringManager.trim()) payload.hiringManager = hiringManager.trim();

      const res = await api.post(`/resume/${analysisId}/cover-letter`, payload, {
        timeout: AI_REQUEST_TIMEOUT,
      });
      const letter = res.data?.data;
      if (letter) {
        setActiveLetter(letter);
        if (onLetterCreated) onLetterCreated(letter);
      }
      toast.success('Cover letter generated!');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to generate cover letter.');
      setError(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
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
    if (ok) toast.success('Cover letter copied!');
    else toast.error('Copy failed. Please copy manually.');
  };

  const handleDownload = (letter) => {
    const fname = `cover-letter-${sanitizeFilename(letter.companyName, 'company')}.txt`;
    downloadTextFile(formatLetterForExport(letter), fname);
    toast.success('Downloaded cover letter.');
  };

  return (
    <div className="space-y-5 animate-slide-up">
      <div className="card">
        <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
          <HiOutlineMail className="w-5 h-5 text-primary-600" />
          Tailored Cover Letter Generator
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Uses your analyzed resume and target job description to draft a personalized letter. Saved drafts persist on this analysis (up to 10).
        </p>

        <ErrorBanner message={error} className="mb-4" />

        <form onSubmit={handleGenerate} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cl-company" className="block text-sm font-medium text-slate-700 mb-1">
                Company Name
              </label>
              <input
                id="cl-company"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g., Acme Corp"
                className="input-field"
                disabled={generating}
              />
            </div>
            <div>
              <label htmlFor="cl-manager" className="block text-sm font-medium text-slate-700 mb-1">
                Hiring Manager <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="cl-manager"
                type="text"
                value={hiringManager}
                onChange={(e) => setHiringManager(e.target.value)}
                placeholder="e.g., Sarah Chen"
                className="input-field"
                disabled={generating}
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700 mb-2">Tone</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cover letter tone">
              {COVER_LETTER_TONES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={tone === opt.value}
                  onClick={() => setTone(opt.value)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    tone === opt.value
                      ? 'bg-primary-50 border-primary-500 text-primary-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={generating || !companyName.trim()}
            className="btn-primary inline-flex items-center gap-2 text-sm"
          >
            {generating ? (
              <>
                <Spinner size="sm" light label="Generating cover letter" />
                Generating Letter...
              </>
            ) : (
              <>
                <HiOutlineSparkles className="w-4 h-4" />
                Generate Cover Letter
              </>
            )}
          </button>
        </form>
      </div>

      {/* Saved Draft Selector */}
      {savedLetters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {savedLetters.map((letter, idx) => {
            const key = letter._id || `${letter.companyName}-${idx}`;
            const isActive = activeLetter && (activeLetter._id === letter._id && activeLetter.createdAt === letter.createdAt);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveLetter(letter)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  isActive
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-primary-300'
                }`}
              >
                {letter.companyName} · {letter.tone}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Letter View */}
      {activeLetter && (
        <div className="card border-primary-200 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-base font-bold text-slate-900">{activeLetter.companyName}</h4>
              <p className="text-xs text-slate-500">
                Tone: <span className="capitalize">{activeLetter.tone}</span>
                {activeLetter.hiringManager ? ` · To: ${activeLetter.hiringManager}` : ''}
                {activeLetter.createdAt ? ` · ${formatDate(activeLetter.createdAt)}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AiModeBadge
                aiPowered={activeLetter.aiPowered}
                usedFallback={activeLetter.usedFallback}
              />
              <button
                type="button"
                onClick={() => handleCopy(activeLetter)}
                className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1"
              >
                <HiOutlineClipboardCopy className="w-4 h-4" />
                Copy
              </button>
              <button
                type="button"
                onClick={() => handleDownload(activeLetter)}
                className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1"
              >
                <HiOutlineDownload className="w-4 h-4" />
                .TXT
              </button>
            </div>
          </div>

          {activeLetter.subjectLine && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm">
              <span className="font-semibold text-slate-700">Subject: </span>
              <span className="text-slate-900">{activeLetter.subjectLine}</span>
            </div>
          )}

          <div className="p-4 bg-white rounded-lg border border-slate-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
            {activeLetter.content}
          </div>
        </div>
      )}
    </div>
  );
}
