import { Cpu, Sparkles } from 'lucide-react';

export default function AiModeBadge({ aiPowered, usedFallback, className = '' }) {
  const isFallback = usedFallback === true || aiPowered === false;
  const isAi = aiPowered === true && !usedFallback;

  if (!isFallback && !isAi) return null;

  if (isFallback) {
    return (
      <span
        className={`badge-warning ${className}`}
        title="Generated using smart heuristic fallback rules because live AI was unavailable."
      >
        <Cpu className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Smart Fallback
      </span>
    );
  }

  return (
    <span
      className={`badge-teal ${className}`}
      title="Powered by live AI model analysis."
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      AI Powered
    </span>
  );
}
