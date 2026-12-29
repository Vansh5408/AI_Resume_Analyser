const SIZE_CLASSES = {
  sm: 'w-4 h-4 border-2',
  md: 'w-6 h-6 border-[3px]',
  lg: 'w-10 h-10 border-[3px]',
  xl: 'w-12 h-12 border-4',
};

export default function Spinner({ size = 'md', light = false, label = 'Loading', className = '' }) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  return (
    <span
      role="status"
      aria-label={label}
      className={`spinner ${sizeClass} ${light ? 'spinner-light' : ''} ${className}`}
    />
  );
}
