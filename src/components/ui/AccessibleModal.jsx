import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import './AccessibleModal.css';

/**
 * Reusable accessible modal dialog with Escape handling, focus restoration,
 * body scroll lock, and consistent Light/Dark styling.
 */
export default function AccessibleModal({
  isOpen = true,
  onClose,
  title,
  ariaLabel,
  maxWidth = '520px',
  children,
  zIndex = 10000
}) {
  const cardRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = requestAnimationFrame(() => {
      if (cardRef.current) {
        const firstFocusable = cardRef.current.querySelector(
          'input, select, textarea, button:not(.accessible-modal-close), [href], [tabindex]:not([tabindex="-1"])'
        );
        if (firstFocusable && typeof firstFocusable.focus === 'function') {
          firstFocusable.focus();
        } else {
          cardRef.current.focus();
        }
      }
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="accessible-modal-overlay"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className="accessible-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || (typeof title === 'string' ? title : 'Dialog')}
        tabIndex={-1}
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="accessible-modal-header">
            <h2 className="accessible-modal-title">{title}</h2>
            <button
              type="button"
              className="accessible-modal-close"
              onClick={onClose}
              aria-label="Close dialog"
            >
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
