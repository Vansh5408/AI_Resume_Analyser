import { Link } from 'react-router-dom';

export default function EmptyState({ icon, title, description, actionLabel, actionTo, onAction }) {
  return (
    <div className="text-center py-10 px-4">
      {icon && (
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-800 mb-1">{title}</h3>
      {description && <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">{description}</p>}
      {actionLabel && actionTo && (
        <Link to={actionTo} className="btn-primary inline-flex items-center gap-2 text-sm py-2 px-4">
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionTo && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary inline-flex items-center gap-2 text-sm py-2 px-4"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
