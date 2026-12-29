import { useRef } from 'react';

/**
 * GPU-composited pointer-tracking radial spotlight card using CSS custom properties.
 * Updates --mx/--my directly on the DOM node for zero React re-renders.
 */
export default function SpotlightCard({
  children,
  className = '',
  as: Component = 'div',
  spotlightColor,
  onMouseMove,
  onMouseLeave,
  style,
  ...props
}) {
  const cardRef = useRef(null);

  const handleMouseMove = (event) => {
    const el = cardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
      el.style.setProperty('--my', `${event.clientY - rect.top}px`);
      el.style.setProperty('--spot-opacity', '1');
    }
    if (onMouseMove) onMouseMove(event);
  };

  const handleMouseLeave = (event) => {
    const el = cardRef.current;
    if (el) {
      el.style.setProperty('--spot-opacity', '0');
    }
    if (onMouseLeave) onMouseLeave(event);
  };

  return (
    <Component
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        '--mx': '50%',
        '--my': '50%',
        '--spot-opacity': '0',
        '--spot-color': spotlightColor || 'var(--spotlight-default)',
        ...style,
      }}
      className={`group relative overflow-hidden surface-card ${className}`}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: 'var(--spot-opacity, 0)',
          background:
            'radial-gradient(360px circle at var(--mx) var(--my), var(--spot-color), transparent 70%)',
        }}
      />
      <div className="relative z-[1] h-full">{children}</div>
    </Component>
  );
}
