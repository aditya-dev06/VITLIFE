import { useState, useCallback } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { ToastContext } from '../../hooks/useToast';
import './Toast.css';

let toastId = 0;

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const COLORS = {
  success: '#e5e7eb',
  error: '#f87171',
  warning: '#fbbf24',
  info: '#a1a1aa',
};

function Toast({ toast, onDismiss }) {
  const Icon = ICONS[toast.type] || ICONS.info;
  const color = COLORS[toast.type] || COLORS.info;
  return (
    <div
      className="toast-item"
      role={toast.type === 'error' ? 'alert' : 'status'}
      style={{ borderLeft: `2px solid ${color}` }}
      onClick={() => onDismiss(toast.id)}
    >
      <span className="toast-icon" style={{ color, display: 'inline-flex' }}>
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="toast-msg">{toast.message}</span>
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss notification"
        onClick={(e) => { e.stopPropagation(); onDismiss(toast.id); }}
      >
        <X size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'info', duration = 2800) => {
    const id = ++toastId;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map(t => (
          <Toast key={t.id} toast={t} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
