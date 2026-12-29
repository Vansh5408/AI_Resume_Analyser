import { HiOutlineExclamationCircle, HiOutlineRefresh } from 'react-icons/hi';

export default function ErrorBanner({ message, onRetry, className = '' }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <HiOutlineExclamationCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm font-medium">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-red-700 border border-red-200 hover:bg-red-100 transition-colors flex-shrink-0"
        >
          <HiOutlineRefresh className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
