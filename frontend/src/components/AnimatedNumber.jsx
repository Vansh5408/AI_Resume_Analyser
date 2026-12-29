import { useEffect, useRef, useState } from 'react';

export default function AnimatedNumber({
  value = 0,
  duration = 850,
  prefix = '',
  suffix = '',
  decimals = 0,
  className = '',
}) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(0);
  const previousRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || duration <= 0) {
      setDisplay(target);
      previousRef.current = target;
      return undefined;
    }

    const from = previousRef.current;
    const to = target;
    let startTime = null;
    let rafId = null;

    const frame = (now) => {
      if (startTime === null) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (to - from) * eased);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        previousRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [target, duration]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-US');

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
