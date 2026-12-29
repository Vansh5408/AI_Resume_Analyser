import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { copyTextToClipboard } from '../../utils/clipboard';
import AiModeBadge from '../AiModeBadge';
import Spinner from '../Spinner';
import {
  HiOutlineSparkles,
  HiOutlineClipboardCopy,
  HiOutlineRefresh,
  HiOutlineLightBulb,
} from 'react-icons/hi';

export default function ResumeEnhancerPanel({
  improvedResume,
  improving,
  onGenerate,
}) {
  const [editedSummary, setEditedSummary] = useState('');

  useEffect(() => {
    setEditedSummary(improvedResume?.improvedSummary || '');
  }, [improvedResume?.improvedSummary]);

  const handleCopy = async (text, label = 'Copied to clipboard!') => {
    const ok = await copyTextToClipboard(text);
    if (ok) toast.success(label);
    else toast.error('Could not copy automatically. Please select and copy manually.');
  };

  const buildFullImprovedText = () => {
    if (!improvedResume) return '';
    const sections = [];
    if (editedSummary.trim()) {
      sections.push(`PROFESSIONAL SUMMARY\n${editedSummary.trim()}`);
    }
    if (improvedResume.improvedBulletPoints?.length > 0) {
      sections.push(
        `IMPROVED EXPERIENCE BULLETS\n${improvedResume.improvedBulletPoints
          .map((item) => `- ${item.improved}`)
          .join('\n')}`
      );
    }
    if (improvedResume.suggestedSkillsSection?.length > 0) {
      sections.push(`SKILLS\n${improvedResume.suggestedSkillsSection.join(', ')}`);
    }
    if (improvedResume.additionalSections?.length > 0) {
      sections.push(
        `RECOMMENDED SECTIONS\n${improvedResume.additionalSections
          .map((s) => typeof s === 'string' ? `- ${s}` : `- ${s.title || s.name}: ${s.suggestion || s.content || ''}`)
          .join('\n')}`
      );
    }
    return sections.join('\n\n');
  };

  if (!improvedResume) {
    return (
      <div className="card border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-primary-50/50 text-center py-10">
        <HiOutlineSparkles className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-slate-900 mb-2">AI Resume Enhancer</h3>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-5">
          Generate a tailored professional summary, upgraded impact bullet points, and a suggested skills section grounded in this job description.
        </p>
        <button
          type="button"
          onClick={() => onGenerate(false)}
          disabled={improving}
          className="btn-success inline-flex items-center gap-2"
        >
          {improving ? (
            <>
              <Spinner size="sm" light label="Generating improved resume" />
              Generating...
            </>
          ) : (
            <>
              <HiOutlineSparkles className="w-5 h-5" />
              Generate Improved Content
            </>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-slide-up">
      {/* Toolbar */}
      <div className="card flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <AiModeBadge
            aiPowered={improvedResume.aiPowered}
            usedFallback={improvedResume.usedFallback}
          />
          {improvedResume.cached && (
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
              Saved Draft
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy(buildFullImprovedText(), 'Copied full improved draft!')}
            className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"
          >
            <HiOutlineClipboardCopy className="w-4 h-4" />
            Copy Full Draft
          </button>
          <button
            type="button"
            onClick={() => onGenerate(true)}
            disabled={improving}
            className="btn-primary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"
          >
            {improving ? (
              <Spinner size="sm" light label="Regenerating" />
            ) : (
              <HiOutlineRefresh className="w-4 h-4" />
            )}
            Regenerate
          </button>
        </div>
      </div>

      {/* Editable Summary */}
      {(improvedResume.improvedSummary || editedSummary) && (
        <div className="card border-emerald-200">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="improved-summary-edit" className="text-base font-bold text-slate-900">
              Improved Professional Summary
            </label>
            <button
              type="button"
              onClick={() => handleCopy(editedSummary, 'Summary copied!')}
              className="text-slate-500 hover:text-primary-700 p-1 rounded"
              aria-label="Copy improved summary"
              title="Copy summary"
            >
              <HiOutlineClipboardCopy className="w-5 h-5" />
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-2">Edit freely before copying into your resume.</p>
          <textarea
            id="improved-summary-edit"
            value={editedSummary}
            onChange={(e) => setEditedSummary(e.target.value)}
            rows={4}
            className="input-field bg-emerald-50/40 text-sm leading-relaxed"
          />
        </div>
      )}

      {/* Side-by-side Bullet Diffs */}
      {improvedResume.improvedBulletPoints?.length > 0 && (
        <div className="card border-blue-200">
          <h3 className="text-base font-bold text-slate-900 mb-3">
            Enhanced Bullet Points ({improvedResume.improvedBulletPoints.length})
          </h3>
          <div className="space-y-3">
            {improvedResume.improvedBulletPoints.map((item, idx) => (
              <div key={idx} className="grid sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/70">
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-100">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700 mb-1">Before</p>
                  <p className="text-xs text-red-900/90 leading-relaxed">{item.original}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 mb-1">After</p>
                    <p className="text-xs text-emerald-950 font-medium leading-relaxed">{item.improved}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.improved, 'Bullet point copied!')}
                    className="self-end inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                    aria-label={`Copy improved bullet ${idx + 1}`}
                  >
                    <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Suggested Skills */}
      {improvedResume.suggestedSkillsSection?.length > 0 && (
        <div className="card border-purple-200">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-slate-900">Suggested Skills Section</h3>
            <button
              type="button"
              onClick={() => handleCopy(improvedResume.suggestedSkillsSection.join(', '), 'Skills copied!')}
              className="text-slate-500 hover:text-primary-700 p-1 rounded"
              aria-label="Copy all suggested skills"
              title="Copy skills"
            >
              <HiOutlineClipboardCopy className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {improvedResume.suggestedSkillsSection.map((skill, idx) => (
              <span
                key={`${skill}-${idx}`}
                className="px-3 py-1 bg-purple-100 text-purple-800 text-xs font-semibold rounded-full"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Additional Sections */}
      {improvedResume.additionalSections?.length > 0 && (
        <div className="card">
          <h3 className="text-base font-bold text-slate-900 mb-3">Recommended Sections to Add</h3>
          <ul className="space-y-2 text-sm text-slate-700">
            {improvedResume.additionalSections.map((sec, idx) => (
              <li key={idx} className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                {typeof sec === 'string' ? (
                  sec
                ) : (
                  <>
                    <span className="font-semibold text-slate-900">{sec.title || sec.name}: </span>
                    <span>{sec.suggestion || sec.content || sec.reason}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Overall Tips */}
      {improvedResume.overallTips && (
        <div className="card border-amber-200 bg-amber-50/50">
          <h3 className="text-base font-bold text-slate-900 mb-2 flex items-center gap-1.5">
            <HiOutlineLightBulb className="w-5 h-5 text-amber-600" />
            Expert Tips
          </h3>
          <p className="text-sm text-slate-700 leading-relaxed">{improvedResume.overallTips}</p>
        </div>
      )}
    </div>
  );
}
