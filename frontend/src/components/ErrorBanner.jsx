import { AlertCircle, RefreshCw } from 'lucide-react';

export default function ErrorBanner({ message, onRetry, className = '' }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200/90 bg-rose-50/90 px-4 py-3.5 text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200 ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-[18px] w-[18px] shrink-0 text-rose-600 dark:text-rose-400"
          aria-hidden="true"
        />
        <p className="text-sm font-medium leading-snug">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100/70 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25 transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}
