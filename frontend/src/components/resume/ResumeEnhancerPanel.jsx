import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  Lightbulb,
  ArrowRight,
  RotateCcw,
  Layers,
  Wand2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { copyTextToClipboard } from '../../utils/clipboard';
import AiModeBadge from '../AiModeBadge';
import SpotlightCard from '../SpotlightCard';
import Spinner from '../Spinner';

export default function ResumeEnhancerPanel({
  improvedResume,
  improving,
  onGenerate,
}) {
  const [editedSummary, setEditedSummary] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    setEditedSummary(improvedResume?.improvedSummary || '');
  }, [improvedResume?.improvedSummary]);

  const handleCopy = async (text, label = 'Copied to clipboard!', key = '') => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      toast.success(label);
      if (key) {
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? '' : prev));
        }, 1800);
      }
    } else {
      toast.error('Could not copy automatically. Please select and copy manually.');
    }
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
          .map((s) =>
            typeof s === 'string'
              ? `- ${s}`
              : `- ${s.title || s.name}: ${s.suggestion || s.content || s.reason || ''}`
          )
          .join('\n')}`
      );
    }
    return sections.join('\n\n');
  };

  if (!improvedResume) {
    return (
      <SpotlightCard className="p-8 sm:p-12 text-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-emerald-500/10 blur-3xl"
        />
        <div className="relative max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-5 shadow-sm">
            <Wand2 className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-display font-bold text-ink tracking-tight mb-2">
            AI Resume Enhancer Studio
          </h3>
          <p className="text-sm text-ink-2 leading-relaxed mb-6">
            Generate a tailored professional summary, high-impact Before → After bullet rewrites,
            and a role-aligned skills section grounded directly in your target job description.
          </p>

          <div className="flex flex-wrap justify-center gap-2 mb-7">
            {['Tailored Summary', 'Before → After Diffs', 'Skills Matrix', 'One-Click Export'].map(
              (feature) => (
                <span
                  key={feature}
                  className="px-3 py-1 rounded-full text-xs font-medium bg-surface-2 border border-subtle text-ink-2"
                >
                  {feature}
                </span>
              )
            )}
          </div>

          <button
            type="button"
            onClick={() => onGenerate(false)}
            disabled={improving}
            className="btn-success inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold"
          >
            {improving ? (
              <>
                <Spinner size="sm" light label="Generating improved resume" />
                Generating Draft...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate Improved Content
              </>
            )}
          </button>
        </div>
      </SpotlightCard>
    );
  }

  const originalSummary = improvedResume.improvedSummary || '';
  const summaryModified = editedSummary !== originalSummary;
  const summaryWords = editedSummary.trim() ? editedSummary.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-5">
      {/* Studio Toolbar */}
      <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <AiModeBadge
            aiPowered={improvedResume.aiPowered}
            usedFallback={improvedResume.usedFallback}
          />
          {improvedResume.cached && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-surface-2 border border-subtle text-ink-2">
              <Layers className="w-3 h-3" />
              Cached Draft
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              handleCopy(buildFullImprovedText(), 'Copied full improved draft!', 'full-draft')
            }
            className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            {copiedKey === 'full-draft' ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedKey === 'full-draft' ? 'Copied Draft' : 'Copy Full Draft'}
          </button>
          <button
            type="button"
            onClick={() => onGenerate(true)}
            disabled={improving}
            className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            {improving ? (
              <Spinner size="sm" light label="Regenerating" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {improving ? 'Regenerating...' : 'Regenerate'}
          </button>
        </div>
      </div>

      {/* Editable Summary */}
      {(improvedResume.improvedSummary || editedSummary) && (
        <div className="surface-card p-5 space-y-3 border-emerald-500/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label
                htmlFor="improved-summary-edit"
                className="text-sm font-display font-bold text-ink block"
              >
                Improved Professional Summary
              </label>
              <p className="text-xs text-ink-muted mt-0.5">
                Customize before copying into your final resume.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-ink-muted px-2 py-1 rounded-lg bg-surface-2 border border-subtle">
                {summaryWords} words
              </span>
              {summaryModified && (
                <button
                  type="button"
                  onClick={() => setEditedSummary(originalSummary)}
                  className="btn-ghost !py-1.5 !px-2.5 text-xs inline-flex items-center gap-1 text-ink-2 hover:text-ink"
                  title="Restore generated summary"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy(editedSummary, 'Summary copied!', 'summary')}
                className="btn-secondary !py-1.5 !px-2.5 text-xs inline-flex items-center gap-1"
                aria-label="Copy improved summary"
              >
                {copiedKey === 'summary' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy
              </button>
            </div>
          </div>

          <textarea
            id="improved-summary-edit"
            value={editedSummary}
            onChange={(e) => setEditedSummary(e.target.value)}
            rows={4}
            className="input-field bg-emerald-500/[0.04] border-emerald-500/20 focus:border-emerald-500/50 text-sm leading-relaxed text-ink resize-y"
          />
        </div>
      )}

      {/* Side-by-Side Before → After Diff Cards */}
      {improvedResume.improvedBulletPoints?.length > 0 && (
        <div className="surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-bold text-ink">
                Before → After Bullet Diffs
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Action-led, metric-friendly rewrites tailored to the target role.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-full bg-surface-2 border border-subtle text-ink-2">
              {improvedResume.improvedBulletPoints.length} diffs
            </span>
          </div>

          <div className="space-y-3">
            {improvedResume.improvedBulletPoints.map((item, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.05, 0.35), duration: 0.25 }}
                className="relative grid md:grid-cols-2 gap-3 p-3 rounded-2xl bg-surface-2/60 border border-subtle"
              >
                {/* Original (Rose) */}
                <div className="p-3.5 rounded-xl bg-rose-500/[0.07] border border-rose-500/20 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      Before
                    </span>
                    <span className="text-[10px] font-mono text-rose-700/70 dark:text-rose-300/70">
                      #{idx + 1}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-rose-950/90 dark:text-rose-100/85 leading-relaxed">
                    {item.original}
                  </p>
                </div>

                {/* Arrow Indicator (Desktop Center) */}
                <div
                  aria-hidden="true"
                  className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-elevated border border-strong text-ink-2 items-center justify-center shadow-sm"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>

                {/* Enhanced (Emerald) */}
                <div className="p-3.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        After
                      </span>
                      <span className="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">
                        Enhanced
                      </span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-emerald-950 dark:text-emerald-50 font-medium leading-relaxed">
                      {item.improved}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(item.improved, 'Bullet point copied!', `bullet-${idx}`)
                    }
                    className="self-end inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 transition-colors"
                    aria-label={`Copy improved bullet ${idx + 1}`}
                  >
                    {copiedKey === `bullet-${idx}` ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === `bullet-${idx}` ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Suggested Skills Chips */}
      {improvedResume.suggestedSkillsSection?.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-bold text-ink">
                Suggested Skills Section
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Click any skill chip to copy it individually, or copy the full list.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  improvedResume.suggestedSkillsSection.join(', '),
                  'Skills copied!',
                  'skills-all'
                )
              }
              className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"
              aria-label="Copy all suggested skills"
            >
              {copiedKey === 'skills-all' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copy All
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {improvedResume.suggestedSkillsSection.map((skill, idx) => (
              <button
                key={`${skill}-${idx}`}
                type="button"
                onClick={() => handleCopy(skill, `Copied "${skill}"`, `skill-${idx}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 transition-colors"
                title={`Copy ${skill}`}
              >
                {copiedKey === `skill-${idx}` && <Check className="w-3 h-3" />}
                {skill}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Additional Sections */}
      {improvedResume.additionalSections?.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-display font-bold text-ink">
            Recommended Sections to Add
          </h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {improvedResume.additionalSections.map((sec, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-surface-2/70 border border-subtle text-xs sm:text-sm text-ink-2 leading-relaxed"
              >
                {typeof sec === 'string' ? (
                  sec
                ) : (
                  <>
                    <p className="font-semibold text-ink mb-1">{sec.title || sec.name}</p>
                    <p>{sec.suggestion || sec.content || sec.reason}</p>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Overall Expert Tips */}
      {improvedResume.overallTips && (
        <div className="surface-card p-5 border-amber-500/25 bg-amber-500/[0.06]">
          <h3 className="text-sm font-display font-bold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-2">
            <Lightbulb className="w-4 h-4" />
            Strategic Polish Tips
          </h3>
          <p className="text-sm text-ink-2 leading-relaxed">{improvedResume.overallTips}</p>
        </div>
      )}
    </div>
  );
}
