import { useEffect, useState } from 'react';
import { clampScore, getScoreColors } from '../constants/options';

/**
 * Accessible circular score gauge with clamped value, WCAG AA text contrast, and mount animation.
 */
export default function ScoreRing({ score, size = 120, label = 'ATS Score', color, suffix = '' }) {
  const safeScore = Math.round(clampScore(score, 100));
  const strokeWidth = Math.max(6, Math.round(size * 0.075));
  const radius = (size - strokeWidth - 4) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (safeScore / 100) * circumference;

  const [animatedOffset, setAnimatedOffset] = useState(circumference);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setAnimatedOffset(targetOffset);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [targetOffset]);

  const palette = getScoreColors(safeScore);
  const strokeColor = color || palette.stroke;
  const textColor = color || palette.text;
  const fontSize = Math.max(15, Math.round(size * 0.24));

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className="relative"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${label}: ${safeScore}${suffix} out of 100`}
      >
        <svg width={size} height={size} className="transform -rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={animatedOffset}
            className="score-ring"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span
            className="font-bold leading-none tabular-nums"
            style={{ color: textColor, fontSize: `${fontSize}px` }}
          >
            {safeScore}
            {suffix && <span style={{ fontSize: `${Math.max(10, Math.round(fontSize * 0.52))}px` }}>{suffix}</span>}
          </span>
        </div>
      </div>
      {label && <span className="text-xs sm:text-sm font-medium text-slate-600 text-center">{label}</span>}
    </div>
  );
}
