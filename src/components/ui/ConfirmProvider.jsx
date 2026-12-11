import { useState, useCallback, useRef, useEffect } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { ConfirmContext } from '../../hooks/useConfirm';
import './ConfirmProvider.css';

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);
  const confirmBtnRef = useRef(null);

  const settle = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((options) => {
    const normalized = typeof options === 'string'
      ? { message: options }
      : (options || {});

    if (resolverRef.current) {
      resolverRef.current(false);
    }

    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        title: normalized.title || 'Confirm Action',
        message: normalized.message || 'Are you sure you want to continue?',
        confirmLabel: normalized.confirmLabel || 'Confirm',
        cancelLabel: normalized.cancelLabel || 'Cancel',
        variant: normalized.variant === 'danger' ? 'danger' : 'primary'
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const timer = requestAnimationFrame(() => confirmBtnRef.current?.focus());
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dialog, settle]);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {dialog && (
        <div className="confirm-overlay" onClick={() => settle(false)}>
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-header">
              <span className={`confirm-icon ${dialog.variant}`} aria-hidden="true">
                {dialog.variant === 'danger' ? <AlertTriangle size={18} /> : <HelpCircle size={18} />}
              </span>
              <h3 id="confirm-dialog-title" className="confirm-title">{dialog.title}</h3>
            </div>
            <p id="confirm-dialog-desc" className="confirm-message">{dialog.message}</p>
            <div className="confirm-actions">
              <button type="button" className="confirm-btn-cancel" onClick={() => settle(false)}>
                {dialog.cancelLabel}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                className={`confirm-btn-ok ${dialog.variant}`}
                onClick={() => settle(true)}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
