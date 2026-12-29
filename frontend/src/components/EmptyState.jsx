import { isValidElement } from 'react';
import { Link } from 'react-router-dom';

function renderIcon(icon) {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  const IconComp = icon;
  return <IconComp className="h-6 w-6" aria-hidden="true" />;
}

export default function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
  className = '',
}) {
  return (
    <div className={`flex flex-col items-center justify-center px-4 py-10 text-center ${className}`}>
      {icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-subtle bg-surface-2/80 text-ink-muted shadow-inner-top">
          {renderIcon(icon)}
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-ink mb-1">{title}</h3>
      {description && (
        <p className="max-w-sm text-sm text-ink-muted leading-relaxed mb-5">{description}</p>
      )}
      {actionLabel && actionTo && (
        <Link to={actionTo} className="btn-primary text-sm !py-2 !px-4">
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionTo && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary text-sm !py-2 !px-4"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
