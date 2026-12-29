export default function BrandMark({ className = 'w-9 h-9' }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cf-brand-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4338CA" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#cf-brand-grad)" />
      <path
        d="M9 22.5L14.5 9.5H17.5L23 22.5H19.6L18.4 19.3H13.6L12.4 22.5H9ZM14.55 16.7H17.45L16 12.6L14.55 16.7Z"
        fill="white"
      />
      <circle cx="24" cy="8.5" r="2.2" fill="#4ADE80" />
    </svg>
  );
}
