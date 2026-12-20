import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cx } from './ui';

const ToastContext = createContext(null);

const ICON = { success: [CheckCircle2, 'text-emerald-500'], warning: [AlertTriangle, 'text-amber-500'], info: [Info, 'text-sky-500'] };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (message, { tone = 'success', title, duration = 5000 } = {}) => {
      seq.current += 1;
      const id = seq.current;
      setToasts((t) => [...t.slice(-3), { id, message, tone, title }]);
      if (duration) setTimeout(() => dismiss(id), duration);
      return id;
    },
    [dismiss]
  );
  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[84px] z-[60] flex flex-col items-center gap-2 px-3 md:bottom-6 md:left-auto md:right-6 md:items-end"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const [Icon, color] = ICON[t.tone] || ICON.info;
          return (
            <div key={t.id} className="pointer-events-auto flex w-full max-w-sm animate-slide-up items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-pop">
              <Icon className={cx('mt-0.5 h-[18px] w-[18px] shrink-0', color)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                {t.title && <p className="font-semibold text-neutral-900">{t.title}</p>}
                <p className="text-neutral-700">{t.message}</p>
              </div>
              <button type="button" onClick={() => dismiss(t.id)} className="-m-1 rounded p-1 text-neutral-400 hover:text-neutral-700" aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
