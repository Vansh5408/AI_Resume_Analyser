import { useId } from 'react';

export default function BrandMark({ className = 'w-9 h-9', glow = false }) {
  const uid = useId().replace(/:/g, '');
  const tileId = `cf-tile-${uid}`;
  const irisId = `cf-iris-${uid}`;
  const sparkId = `cf-spark-${uid}`;

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      {glow && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-2xl bg-gradient-to-tr from-brand-600/45 via-brand-400/35 to-teal-400/35 blur-md opacity-80"
        />
      )}
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={tileId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E1B4B" />
            <stop offset="55%" stopColor="#312E81" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id={irisId} x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A5B4FC" />
            <stop offset="50%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
          <linearGradient id={sparkId} x1="18" y1="5" x2="26" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#5EEAD4" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill={`url(#${tileId})`} />
        <rect
          x="0.75"
          y="0.75"
          width="30.5"
          height="30.5"
          rx="8.25"
          stroke="white"
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />
        <path
          d="M16 5.5L24.5 14L16 26.5L7.5 14L16 5.5Z"
          fill={`url(#${irisId})`}
          fillOpacity="0.22"
        />
        <path d="M16 6.8L22.6 13.8L16 24.4L9.4 13.8L16 6.8Z" fill={`url(#${irisId})`} />
        <path d="M16 6.8L22.6 13.8H16V6.8Z" fill="white" fillOpacity="0.28" />
        <path d="M16 13.8V24.4L9.4 13.8H16Z" fill="#07090F" fillOpacity="0.22" />
        <path
          d="M24 5.5L24.8 7.7L27 8.5L24.8 9.3L24 11.5L23.2 9.3L21 8.5L23.2 7.7L24 5.5Z"
          fill={`url(#${sparkId})`}
        />
      </svg>
    </span>
  );
}
