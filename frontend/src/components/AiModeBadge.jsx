import { HiOutlineSparkles, HiOutlineChip } from 'react-icons/hi';

export default function AiModeBadge({ aiPowered, usedFallback, className = '' }) {
  const isFallback = usedFallback === true || aiPowered === false;
  const isAi = aiPowered === true && !usedFallback;

  if (!isFallback && !isAi) return null;

  if (isFallback) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200 ${className}`}
        title="Generated using smart heuristic fallback rules because live AI was unavailable."
      >
        <HiOutlineChip className="w-3.5 h-3.5" />
        Smart Fallback Mode
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-200 ${className}`}
      title="Powered by live AI model analysis."
    >
      <HiOutlineSparkles className="w-3.5 h-3.5" />
      AI Powered
    </span>
  );
}
