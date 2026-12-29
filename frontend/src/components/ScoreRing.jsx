import { useEffect, useId, useRef, useState } from 'react';
import { clampScore, getScoreColors } from '../constants/options';
import { useTheme } from '../context/ThemeContext';

/**
 * Multi-stop SVG gradient score ring with ambient glow, dark-aware track,
 * smooth rAF count-up animation, and full WCAG accessibility.
 */
export default function ScoreRing({
  score,
  size = 120,
  label = 'ATS Score',
  color,
  suffix = '',
  subtitle,
  className = '',
}) {
  const { isDark } = useTheme();
  const uid = useId().replace(/:/g, '');
  const gradId = `cf-ring-${uid}`;

  const safeScore = Math.round(clampScore(score, 100));
  const strokeWidth = Math.max(6, Math.round(size * 0.075));
  const pad = Math.max(6, Math.round(strokeWidth * 0.6));
  const radius = Math.max(8, (size - strokeWidth - pad) / 2);
  const circumference = 2 * Math.PI * radius;

  const [displayScore, setDisplayScore] = useState(0);
  const prevScoreRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplayScore(safeScore);
      prevScoreRef.current = safeScore;
      return undefined;
    }

    const from = prevScoreRef.current;
    const to = safeScore;
    const duration = 850;
    let startTime = null;
    let rafId = null;

    const tick = (now) => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;
      setDisplayScore(current);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevScoreRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [safeScore]);

  const palette = getScoreColors(safeScore, isDark);
  const strokeStart = color || palette.stroke;
  const strokeEnd = color || palette.strokeEnd;
  const textColor = color || palette.text;
  const dashOffset = circumference - (clampScore(displayScore, 100) / 100) * circumference;
  const fontSize = Math.max(15, Math.round(size * 0.24));
  const showSubtitleInside = Boolean(subtitle && size >= 110);

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${label || 'Score'}: ${safeScore}${suffix} out of 100`}
      >
        {/* Subtle radial glow halo */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-full blur-xl opacity-45 dark:opacity-55 transition-opacity duration-500"
          style={{ background: color ? color : palette.glow }}
        />

        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="relative -rotate-90"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={strokeStart} />
              <stop offset="100%" stopColor={strokeEnd} />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span
            className="font-display font-bold leading-none tabular-nums tracking-tight"
            style={{ color: textColor, fontSize: `${fontSize}px` }}
          >
            {Math.round(displayScore)}
            {suffix && (
              <span
                className="font-semibold opacity-80"
                style={{ fontSize: `${Math.max(10, Math.round(fontSize * 0.5))}px` }}
              >
                {suffix}
              </span>
            )}
          </span>
          {showSubtitleInside && (
            <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted leading-none">
              {subtitle}
            </span>
          )}
        </div>
      </div>

      {label && (
        <div className="flex flex-col items-center text-center">
          <span className="text-xs sm:text-sm font-medium text-ink-2">{label}</span>
          {subtitle && !showSubtitleInside && (
            <span className="text-[11px] text-ink-muted leading-tight">{subtitle}</span>
          )}
        </div>
      )}
    </div>
  );
}
