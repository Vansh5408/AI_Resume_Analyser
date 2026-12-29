import { isValidElement } from 'react';
import { motion } from 'framer-motion';

const SIZE_STYLES = {
  sm: {
    container: 'p-1 rounded-xl gap-0.5',
    item: 'px-2.5 py-1.5 text-xs rounded-lg gap-1.5',
    icon: 'w-3.5 h-3.5',
  },
  md: {
    container: 'p-1 rounded-xl gap-1',
    item: 'px-3.5 py-2 text-xs sm:text-sm rounded-lg gap-2',
    icon: 'w-4 h-4',
  },
  lg: {
    container: 'p-1.5 rounded-2xl gap-1',
    item: 'px-4 py-2.5 text-sm rounded-xl gap-2',
    icon: 'w-4 h-4',
  },
};

function renderIcon(icon, iconClass) {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  const IconComp = icon;
  return <IconComp className={iconClass} aria-hidden="true" />;
}

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  layoutId = 'cf-segmented-pill',
  size = 'md',
  className = '',
  fullWidth = false,
  ariaLabel = 'Options',
}) {
  const styles = SIZE_STYLES[size] || SIZE_STYLES.md;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center bg-surface-2/90 border border-subtle shadow-inner ${styles.container} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={option.disabled}
            onClick={() => onChange?.(option.value)}
            className={`relative inline-flex items-center justify-center font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:opacity-45 disabled:cursor-not-allowed ${
              fullWidth ? 'flex-1' : ''
            } ${styles.item} ${isActive ? 'text-ink' : 'text-ink-muted hover:text-ink-2'}`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-[inherit] bg-surface border border-subtle/90 shadow-sm dark:bg-elevated dark:border-white/10"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {renderIcon(option.icon, styles.icon)}
              <span>{option.label}</span>
              {option.badge !== undefined && option.badge !== null && option.badge !== '' && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full leading-none tabular-nums ${
                    isActive
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                      : 'bg-canvas/70 text-ink-muted'
                  }`}
                >
                  {option.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
