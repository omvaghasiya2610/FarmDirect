import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import i18n from '../i18n';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    wrapper: 'bg-farm-50 border-farm-300 text-farm-900',
    icon: CheckCircle2,
    iconColor: 'text-farm-600',
    label: 'Success',
  },
  error: {
    wrapper: 'bg-red-50 border-red-300 text-red-950',
    icon: AlertCircle,
    iconColor: 'text-red-600',
    label: 'Error',
  },
  info: {
    wrapper: 'bg-earth-50 border-earth-300 text-earth-900',
    icon: Info,
    iconColor: 'text-earth-700',
    label: 'Info',
  },
};

function ToastItem({ toast, onDismiss }) {
  const elRef = useRef(null);
  const timerRef = useRef(null);
  const pausedRef = useRef(false);
  const style = TOAST_STYLES[toast.type] || TOAST_STYLES.info;
  const Icon = style.icon;

  const startTimer = useCallback(() => {
    if (!toast.duration || toast.duration <= 0) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (!pausedRef.current) {
        onDismiss(toast.id);
      }
    }, toast.duration);
  }, [toast.duration, toast.id, onDismiss]);

  useEffect(() => {
    const el = elRef.current;
    if (el) {
      el.setAttribute('popover', 'manual');
      try {
        el.showPopover?.();
      } catch {
        // Fallback when popover is unsupported before polyfill loads
      }
    }
    startTimer();
    return () => {
      clearTimeout(timerRef.current);
      try {
        el?.hidePopover?.();
      } catch {
        // Ignore if already hidden
      }
    };
  }, [startTimer]);

  const handlePause = () => {
    pausedRef.current = true;
    clearTimeout(timerRef.current);
  };

  const handleResume = () => {
    pausedRef.current = false;
    startTimer();
  };

  return (
    <div
      ref={elRef}
      role="status"
      onMouseEnter={handlePause}
      onMouseLeave={handleResume}
      onFocus={handlePause}
      onBlur={handleResume}
      className={`toast-item flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${style.wrapper}`}
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm leading-snug">
        {toast.title && <p className="font-semibold">{toast.title}</p>}
        <p className="text-stone-700">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={i18n.t('common.close')}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-black/5 hover:text-stone-800"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [announcement, setAnnouncement] = useState('');

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, { type = 'info', title = '', duration = 4500 } = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type, title, duration }]);

    const spokenText = title ? `${title}. ${message}` : message;
    if (typeof document.ariaNotify === 'function') {
      document.ariaNotify(spokenText);
    } else {
      setAnnouncement('');
      requestAnimationFrame(() => setAnnouncement(spokenText));
    }

    return id;
  }, []);

  const value = {
    showToast,
    success: (msg, opts) => showToast(msg, { ...opts, type: 'success' }),
    error: (msg, opts) => showToast(msg, { ...opts, type: 'error', duration: 6000 }),
    info: (msg, opts) => showToast(msg, { ...opts, type: 'info' }),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Accessible screen-reader announcement region */}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Persistent toast notification region */}
      <div
        role="region"
        aria-label="Notifications"
        className="toast-stack-fixed"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
};
